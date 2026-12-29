import { expect, it, vi } from 'vitest'
import { DAY_S, EMPTY_KG } from '../engine/usage'
import { customerById } from './store'
import { needsOrder, viewAt } from './view'
import { DEFAULT_POLICY } from '../engine/forecast'

vi.hoisted(() => {
  vi.useFakeTimers({ now: Date.UTC(2027, 0, 4, 12) })
  vi.stubGlobal('location', { hostname: 'localhost', protocol: 'http:' })
  vi.stubGlobal('document', { hidden: false })
})

it('automatic ordering keeps twelve kitchens cooking for a month', async () => {
  const { getState, set } = await import('./store')
  const start = getState().now
  const hoursPerTick = 6
  set({ autoOrder: true, playing: true, speed: hoursPerTick * 3600 * 5 })
  vi.advanceTimersByTime(200 * ((30 * 24) / hoursPerTick))
  const s = getState()
  expect(s.now - start).toBe(30 * DAY_S)
  const delivered = s.orders.filter((o) => o.delivered)
  expect(delivered.length).toBeGreaterThan(15)
  // Never two orders for the same cylinder at once.
  for (const o of s.orders) expect(s.orders.filter((p) => p.customerId === o.customerId && p.placedAt > o.placedAt && p.placedAt < o.arrivesAt)).toHaveLength(0)
  const dry = Object.values(s.runs).filter((r) => r.truth.some((kg, i) => r.t[i] > start + 3 * DAY_S && r.t[i] <= s.now && kg <= EMPTY_KG))
  expect(dry).toHaveLength(0)
})

it('orders for an empty cylinder, a brand new low one and a silent scale, but not for a missing cylinder', () => {
  const c = customerById('sim-02')
  const track = (kg: number, n = 4) => ({ t: Array.from({ length: n }, (_, i) => i * 300), gross: Array(n).fill(kg), temp: Array(n).fill(null) })
  const at = (kg: number) => needsOrder(viewAt({ ...c, id: `t${kg}` }, track(kg), 1000), DEFAULT_POLICY)
  expect(at(c.tareKg + 0.1)).toBe(true)
  expect(at(c.tareKg + c.capacityKg * 0.15)).toBe(true)
  expect(at(c.tareKg + c.capacityKg * 0.9)).toBe(false)
  expect(at(0)).toBe(false)

  // 0.5 kg a day for ten days, then nothing: normal cooking is assumed to carry on.
  const n = 10 * 288
  const t = Array.from({ length: n }, (_, i) => i * 300)
  const steady = { t, gross: t.map((x) => c.tareKg + c.capacityKg - (0.5 * x) / DAY_S), temp: t.map(() => null) }
  const silent = (days: number) => needsOrder(viewAt({ ...c, id: 'silent' }, steady, t[n - 1] + days * DAY_S, t[n - 1]), DEFAULT_POLICY)
  expect(silent(0)).toBe(false)
  expect(silent(20)).toBe(true)
})
