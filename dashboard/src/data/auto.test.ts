import { expect, it, vi } from 'vitest'
import { DAY_S, EMPTY_KG } from '../engine/usage'
import { FLEET } from './fleet'
import { slots, validPhone } from './orders'
import { customerById } from './store'
import { needsOrder, newCylinder, viewAt } from './view'
import { DEFAULT_POLICY } from '../engine/forecast'

vi.hoisted(() => {
  vi.useFakeTimers({ now: Date.UTC(2027, 0, 4, 12) })
  vi.stubGlobal('location', { hostname: 'localhost', protocol: 'http:' })
  vi.stubGlobal('document', { hidden: false })
})

it('automatic ordering keeps twelve kitchens cooking for a month', async () => {
  const { getState, set } = await import('./store')
  const plans = Object.fromEntries(FLEET.map((c) => [c.id, { auto: true, paused: false, backupName: 'Ama', backupPhone: '000 000 0000' }]))
  const start = getState().now
  const hoursPerTick = 6
  set({ plans, playing: true, speed: hoursPerTick * 3600 * 5 })
  vi.advanceTimersByTime(200 * ((30 * 24) / hoursPerTick))
  const s = getState()
  expect(s.now - start).toBe(30 * DAY_S)
  const delivered = s.orders.filter((o) => o.status === 'delivered')
  expect(delivered.length).toBeGreaterThan(15)
  // Never two orders for the same cylinder at once.
  for (const o of s.orders) expect(s.orders.filter((p) => p.customerId === o.customerId && p.placedAt > o.placedAt && p.placedAt < o.arrivesAt)).toHaveLength(0)
  const dry = Object.values(s.runs).filter((r) => r.truth.some((kg, i) => r.t[i] > start + 3 * DAY_S && r.t[i] <= s.now && kg <= EMPTY_KG))
  expect(dry).toHaveLength(0)
}, 20000)

it('orders by itself only with a backup collector, and stays quiet after a cancellation until the next refill', async () => {
  const { cancelOrder, getState, moveOrder, openOrder, placeOrder, planFor, resetSim, set, setAutoForAll, setPlan, swapNow } = await import('./store')
  resetSim()
  setAutoForAll(true)
  set({ playing: true, speed: 3 * 3600 * 5 })
  vi.advanceTimersByTime(200 * 8 * 14)
  set({ playing: false })
  expect(new Set(getState().orders.map((o) => o.customerId)).size).toBeGreaterThan(4)
  for (const id of ['sim-05', 'sim-08', 'sim-12']) expect(getState().orders.some((o) => o.customerId === id)).toBe(false)

  const id = 'sim-02'
  if (openOrder(id)) set({ orders: getState().orders.filter((o) => o.customerId !== id) })
  setPlan(id, { auto: true, paused: false })
  placeOrder(id, true)
  const [slot] = slots(openOrder(id)!, getState().now, 48, null)
  expect(slot.at).toBeGreaterThanOrEqual(openOrder(id)!.arrivesAt)
  moveOrder(id, slot.at)
  expect(openOrder(id)).toMatchObject({ arrivesAt: slot.at, moved: true })
  cancelOrder(id)
  expect(openOrder(id)).toBeUndefined()
  expect(planFor(id).paused).toBe(true)
  const count = getState().orders.length
  set({ playing: true })
  vi.advanceTimersByTime(200 * 8 * 20)
  expect(getState().orders.slice(count).some((o) => o.customerId === id)).toBe(false)
  swapNow(id)
  expect(planFor(id).paused).toBe(false)

  // Too late once it's on the truck.
  setPlan(id, { auto: false })
  placeOrder(id)
  set({ orders: getState().orders.map((o) => (o.customerId === id && o.status === 'open' ? { ...o, arrivesAt: getState().now + 3600 } : o)) })
  cancelOrder(id)
  expect(openOrder(id)).toBeDefined()
  expect(['0241234567', '+233 24 123 4567', '024-123-4567', '24123456', 'hello'].map(validPhone)).toEqual([true, true, true, false, false])
}, 20000)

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

it('asks for the empty weight again when a different cylinder arrives', () => {
  const c = { ...customerById('sim-02'), id: 'swap', capacityKg: 6, tareKg: 8 }
  // Nearly empty, then a full 6 kg cylinder whose steel weighs 8.7 kg.
  const gross = [...Array(20).fill(8.5), ...Array(20).fill(14.7)]
  const v = viewAt(c, { t: gross.map((_, i) => i * 60), gross, temp: gross.map(() => null) }, 2400)
  expect(newCylinder(v)).toMatchObject({ at: 1200 })
  expect(newCylinder(v)!.tareIfFull).toBeCloseTo(8.7)
  expect(newCylinder(v, 1300)).toBeNull()
})
