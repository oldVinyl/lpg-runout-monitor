/** Turns scale readings into gas remaining, daily use, and swap / disturbance events. */
import { clamp, median } from './stats'
import { DAY_S, type Track } from './usage'

export const JUMP_KG = 0.5 // no burner uses this much between readings, so it isn't cooking
const PERSIST = 3 // readings a new level must hold before it is believed...
const PERSIST_S = 30 // ...and for how long, so a lean isn't a swap when readings come every 5 s

const GAP_S = 900 // silence longer than this may hide cooking...
const GAP_KG_PER_H = 1 // ...at up to this rate, about four burners

export type ChangeKind = 'refill' | 'removed' | 'drop' | 'disturbance'

export interface Change {
  at: number
  kind: ChangeKind
  kg: number // size of the jump
}

export interface Analysis {
  t: number[]
  remaining: number[] // smoothed and clamped to [0, capacity]
  net: number[] // accepted gas level, unclamped; NaN where the reading was rejected
  changes: Change[]
  capacityKg: number
}

export function analyse(track: Track, tareKg: number, capacityKg: number): Analysis {
  const n = track.t.length
  const remaining = new Array<number>(n)
  const net = new Array<number>(n)
  const changes: Change[] = []
  let recent: number[] = [] // last accepted levels
  let pending: { i: number; level: number }[] = []
  let lastGood = -1

  const accept = (i: number, level: number) => {
    recent.push(level)
    if (recent.length > 5) recent.shift()
    net[i] = level
    lastGood = i
  }

  for (let i = 0; i < n; i++) {
    const level = track.gross[i] - tareKg
    const current = recent.length ? median(recent) : level
    // After a power cut, a lower level is gas that was cooked with while nobody was measuring.
    const gap = lastGood >= 0 && lastGood === i - 1 ? track.t[i] - track.t[lastGood] : 0
    if (gap > GAP_S && current - level > JUMP_KG && current - level <= JUMP_KG + (gap / 3600) * GAP_KG_PER_H && level > -JUMP_KG) recent = []
    const cooked = !recent.length
    if (cooked || Math.abs(level - current) <= JUMP_KG) {
      if (pending.length) changes.push({ at: track.t[pending[0].i], kind: 'disturbance', kg: pending[0].level - current })
      pending = []
      accept(i, level)
    } else {
      net[i] = NaN
      if (pending.length && Math.abs(level - median(pending.map((p) => p.level))) > JUMP_KG) {
        changes.push({ at: track.t[pending[0].i], kind: 'disturbance', kg: pending[0].level - current })
        pending = []
      }
      pending.push({ i, level })
      if (pending.length >= PERSIST && track.t[i] - track.t[pending[0].i] >= PERSIST_S) {
        // The new level held: the cylinder itself changed.
        const kg = median(pending.map((p) => p.level)) - current
        const kind = track.gross[i] < tareKg * 0.5 ? 'removed' : kg > 0 ? 'refill' : 'drop'
        changes.push({ at: track.t[pending[0].i], kind, kg })
        recent = []
        for (const p of pending) accept(p.i, p.level)
        pending = []
      }
    }
    remaining[i] = clamp(recent.length ? median(recent) : 0, 0, capacityKg)
  }
  return { t: track.t, remaining, net, changes, capacityKg }
}

/** Index of the last reading at or before `now`, or -1. */
export function indexAt(t: number[], now: number): number {
  let lo = 0
  let hi = t.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (t[mid] <= now) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}

export interface DayUse {
  day: number // epoch seconds at 00:00 UTC
  kg: number
}

/**
 * Gas used on each complete UTC day before `now`.
 *
 * Uses the fall between robust start and end levels, split at every swap. Adding up every
 * small drop looks equivalent but isn't: sensor noise falls as often as it rises, and at 15 g
 * of noise that would invent kilograms of use per day (see engine.test.ts).
 */
export function dailyUse(a: Analysis, now: number): DayUse[] {
  const out: DayUse[] = []
  if (!a.t.length) return out
  const steps = a.changes.filter((c) => c.kind !== 'disturbance').map((c) => c.at)
  const firstDay = Math.ceil(a.t[0] / DAY_S) * DAY_S
  for (let day = firstDay; day + DAY_S <= now; day += DAY_S) {
    const cuts = [day, ...steps.filter((s) => s > day && s < day + DAY_S), day + DAY_S]
    let kg = 0
    let seen = 0
    for (let k = 0; k + 1 < cuts.length; k++) {
      const lo = indexAt(a.t, cuts[k] - 1) + 1
      const hi = indexAt(a.t, cuts[k + 1] - 1)
      const levels: number[] = []
      for (let i = lo; i <= hi; i++) if (!Number.isNaN(a.net[i])) levels.push(a.net[i])
      if (levels.length < 4) continue
      const edge = Math.min(6, Math.floor(levels.length / 2))
      kg += Math.max(0, median(levels.slice(0, edge)) - median(levels.slice(-edge)))
      seen += levels.length
    }
    if (seen) out.push({ day, kg })
  }
  return out
}
