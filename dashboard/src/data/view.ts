/** One cylinder at one moment, computed the same way for simulated, live and replayed data. */
import { analyse, dailyUse, indexAt, type Analysis, type Change, type DayUse } from '../engine/estimate'
import { ageForecast, forecast, orderInDays, type Forecast, type Policy } from '../engine/forecast'
import { median } from '../engine/stats'
import { DAY_S, EMPTY_KG, type Customer, type Track } from '../engine/usage'

export interface CylinderView {
  customer: Customer
  now: number
  a: Analysis
  index: number // latest reading at `now`, -1 when there is none
  lastAt: number | null
  remainingKg: number
  absent: boolean // the scale reads less than the empty cylinder weighs
  staleDays: number // time since the last reading
  fraction: number
  tempC: number | null
  burning: boolean
  daily: DayUse[]
  cycleDaily: number[] // complete days since this cylinder arrived
  cycleStartKg: number
  f: Forecast | null
  changes: Change[]
}

interface Cached {
  track: Track
  tare: number
  cap: number
  a: Analysis
  day: number
  daily: DayUse[]
  key: string
  f: Forecast | null
}
const cache = new Map<string, Cached>()

/**
 * A full cylinder arrived after the empty weight was last checked. Swapped cylinders rarely weigh the same,
 * so ask again. `tareIfFull` is what the stamp should roughly say if the new one came full.
 */
export function newCylinder(v: CylinderView, checkedAt = 0): { at: number; tareIfFull: number } | null {
  const last = v.changes.filter((c) => c.kind === 'refill' && c.at > checkedAt).at(-1)
  const i = last ? v.a.t.findIndex((t, k) => t >= last.at && !Number.isNaN(v.a.net[k])) : -1
  return last && i >= 0 ? { at: last.at, tareIfFull: v.a.net[i] + v.customer.tareKg - v.customer.capacityKg } : null
}

export function viewAt(customer: Customer, track: Track, now: number, seenUntil = now): CylinderView {
  let c = cache.get(customer.id)
  if (!c || c.track !== track || c.tare !== customer.tareKg || c.cap !== customer.capacityKg) {
    c = { track, tare: customer.tareKg, cap: customer.capacityKg, a: analyse(track, customer.tareKg, customer.capacityKg), day: -1, daily: [], key: '', f: null }
    cache.set(customer.id, c)
  }
  const { a } = c
  const t = Math.min(now, seenUntil)
  const index = indexAt(a.t, t)
  const day = Math.floor(t / DAY_S)
  if (c.day !== day) {
    c.day = day
    c.daily = dailyUse(a, t)
  }
  const remainingKg = index >= 0 ? a.remaining[index] : 0
  const key = `${Math.floor(t / 3600)}|${remainingKg.toFixed(1)}`
  if (c.key !== key) {
    c.key = key
    c.f = index >= 0 ? forecast(remainingKg, c.daily.map((d) => d.kg), t) : null
  }

  const staleDays = index >= 0 ? Math.max(0, now - a.t[index]) / DAY_S : 0
  const changes = a.changes.filter((x) => x.at <= t)
  const swap = changes.filter((x) => x.kind === 'refill').at(-1)
  const cycleFrom = swap ? swap.at : (a.t[0] ?? 0)
  const startIndex = indexAt(a.t, cycleFrom + (swap ? 1200 : 0))

  // Burning: the level fell steadily across roughly the last half hour.
  const recent: number[] = []
  for (let i = index; i >= 0 && a.t[i] > t - 2700 && recent.length < 400; i--) if (!Number.isNaN(a.net[i])) recent.push(a.net[i])
  const third = Math.floor(recent.length / 3)
  const burning = third >= 2 && median(recent.slice(-third)) - median(recent.slice(0, third)) > 0.045

  return {
    customer, now, a, index,
    lastAt: index >= 0 ? a.t[index] : null,
    remainingKg,
    absent: index >= 0 && a.net[index] < -0.3,
    staleDays,
    fraction: remainingKg / customer.capacityKg,
    tempC: index >= 0 ? track.temp[index] : null,
    burning,
    daily: c.daily,
    cycleDaily: c.daily.filter((d) => d.day >= cycleFrom).map((d) => d.kg),
    cycleStartKg: startIndex >= 0 ? Math.max(remainingKg, a.remaining[startIndex]) : customer.capacityKg,
    // An empty cylinder has nothing left to forecast. A quiet scale's forecast keeps counting down.
    f: remainingKg <= EMPTY_KG || !c.f ? null : staleDays > STALE_DAYS ? ageForecast(c.f, (now - c.f.asOf) / DAY_S) : c.f,
    changes,
  }
}

/** Longer than any normal gap between readings. */
export const STALE_DAYS = 2 / 24

/** Days until an order is due, 0 or less for now, or null when there's nothing to go on. */
export function orderDue(v: CylinderView, p: Policy): number | null {
  if (v.index < 0 || v.absent) return null
  if (v.remainingKg <= EMPTY_KG) return 0
  if (!v.f) return v.fraction <= 0.2 ? 0 : null // too new to forecast, so fall back on a plain threshold
  return orderInDays(v.f, p)
}

export const needsOrder = (v: CylinderView, p: Policy) => (orderDue(v, p) ?? 1) <= 0
