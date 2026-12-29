/**
 * Household and chop-bar gas use, simulated at 5-minute steps (docs/mvp-roadmap.md, 31 Dec).
 * Produces the true gas remaining and what the scale would report.
 */
import { makeRng, normal, uniform, type Rng } from './rng'

export const STEP_S = 300
export const DAY_S = 86400
export const EMPTY_KG = 0.2 // usable-empty: the flame dies before the cylinder is truly empty

export type Profile = 'household' | 'chopbar'

export interface Customer {
  id: string
  name: string
  area: string
  profile: Profile
  capacityKg: number
  tareKg: number
  seed: number
}

/** What the scale reports over time. Shared by the simulator, live MQTT and CSV replay. */
export interface Track {
  t: number[] // epoch seconds, UTC
  gross: number[] // filtered kg on the platform, cylinder included
  temp: (number | null)[]
}

export interface SimRun extends Track {
  truth: number[] // true gas remaining, kg
  lean: boolean[] // true where someone was leaning on the cylinder
  runoutAt: number | null // first time truth reaches EMPTY_KG
  refills: number[]
}

interface Burn {
  from: number // seconds into the day
  to: number
  kgPerHour: number
}

function dayOfCooking(r: Rng, profile: Profile, weekend: boolean): Burn[] {
  const busy = (weekend ? 1.4 : 1) * (r() < 0.05 ? 2.5 : 1) // weekends, and the odd party or funeral
  const burns: Burn[] = []
  const add = (hour: number, spreadH: number, minutes: number) => {
    const from = (hour + uniform(r, -spreadH, spreadH)) * 3600
    burns.push({ from, to: from + minutes * 60, kgPerHour: uniform(r, 0.18, 0.25) * busy })
  }
  if (profile === 'household') {
    if (r() < 0.6) add(6.5, 0.5, uniform(r, 15, 25))
    if (r() < 0.5) add(12.5, 0.75, uniform(r, 30, 60))
    if (r() < 0.95) add(18.5, 0.75, uniform(r, 40, 90))
  } else {
    add(7, 0.5, uniform(r, 6, 10) * 60)
  }
  return burns
}

export interface SimOptions {
  startSec: number
  days: number
  initialKg?: number
  noiseKg?: number
  driftKgPerDay?: number
  leansPerDay?: number
  /** Before this time an empty cylinder is swapped 4 h after running out, to give realistic history. */
  autoRefillUntil?: number
  stopAtRunout?: boolean
}

export function simulate(c: Customer, o: SimOptions): SimRun {
  const r = makeRng(c.seed)
  const noise = makeRng(c.seed ^ 0x5eed) // separate stream: changing noise never changes the cooking
  const { noiseKg = 0.015, driftKgPerDay = 0.002, leansPerDay = 1 } = o
  const run: SimRun = { t: [], gross: [], temp: [], truth: [], lean: [], runoutAt: null, refills: [] }

  let gas = o.initialKg ?? c.capacityKg
  let emptySince: number | null = null
  for (let d = 0; d < o.days; d++) {
    const dayStart = o.startSec + d * DAY_S
    const dow = new Date(dayStart * 1000).getUTCDay()
    const burns = dayOfCooking(r, c.profile, dow === 0 || dow === 6)
    for (let s = 0; s < DAY_S; s += STEP_S) {
      const t = dayStart + s
      let burnt = 0
      for (const b of burns) {
        burnt += (Math.max(0, Math.min(b.to, s + STEP_S) - Math.max(b.from, s)) / 3600) * b.kgPerHour
      }
      gas = Math.max(0, gas - burnt)
      if (gas <= EMPTY_KG) {
        run.runoutAt ??= t
        emptySince ??= t
        if (o.autoRefillUntil && t < o.autoRefillUntil && t - emptySince >= 4 * 3600) {
          gas = c.capacityKg
          emptySince = null
          run.runoutAt = null
          run.refills.push(t)
        }
      }
      const lean = noise() < (leansPerDay * STEP_S) / DAY_S
      const extra = lean ? uniform(noise, 3, 8) : 0
      const hour = s / 3600
      run.t.push(t)
      run.truth.push(gas)
      run.lean.push(lean)
      run.gross.push(c.tareKg + gas + (driftKgPerDay * (t - o.startSec)) / DAY_S + normal(noise, noiseKg) + extra)
      run.temp.push(27.5 + 4 * Math.sin(((hour - 9) / 24) * 2 * Math.PI) + normal(noise, 0.15))
      if (o.stopAtRunout && run.runoutAt !== null && t - run.runoutAt > DAY_S / 4) return run
    }
  }
  return run
}

/** Replace the cylinder at time `at`: everything after it is recalculated from a full cylinder. */
export function swapCylinder(run: SimRun, c: Customer, at: number): SimRun {
  const i = run.t.findIndex((t) => t >= at)
  if (i < 0) return run
  const next: SimRun = { ...run, gross: [...run.gross], truth: [...run.truth], refills: [...run.refills, at], runoutAt: null }
  // Re-draw the cooking from the same day so habits carry on, starting from full.
  const dayStart = Math.floor(run.t[i] / DAY_S) * DAY_S
  const days = Math.ceil((run.t[run.t.length - 1] - dayStart) / DAY_S) + 1
  const fresh = simulate({ ...c, seed: c.seed + next.refills.length * 101 }, { startSec: dayStart, days, initialKg: 1000 })
  const offset = Math.round((run.t[i] - dayStart) / STEP_S)
  const base = fresh.truth[offset]
  for (let k = i; k < run.t.length; k++) {
    const gas = Math.max(0, c.capacityKg - (base - fresh.truth[offset + k - i]))
    next.gross[k] = run.gross[k] - run.truth[k] + gas
    next.truth[k] = gas
    if (gas <= EMPTY_KG) next.runoutAt ??= run.t[k]
  }
  return next
}
