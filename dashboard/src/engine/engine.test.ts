import { describe, expect, it } from 'vitest'
import { bufferMinutes, simulateOutage } from './buffer'
import { assessCalibration } from './calibration'
import { analyse, dailyUse } from './estimate'
import { evaluate, evaluateSignal, DEFAULT_EVAL } from './evaluate'
import { ageForecast, chanceEmptyWithin, DEFAULT_POLICY, forecast, orderInDays, shouldOrder } from './forecast'
import { makeRng } from './rng'
import { mean } from './stats'
import { DAY_S, simulate, swapCylinder, type Customer } from './usage'

const START = Date.UTC(2027, 0, 4) / 1000
const home: Customer = { id: 'x', name: 'x', area: '', profile: 'household', capacityKg: 12.5, tareKg: 14, seed: 42 }

describe('simulator', () => {
  it('is reproducible for a seed and different across seeds', () => {
    const o = { startSec: START, days: 5 }
    expect(simulate(home, o)).toEqual(simulate(home, o))
    expect(simulate({ ...home, seed: 43 }, o).truth).not.toEqual(simulate(home, o).truth)
  })
  it('never gains gas without a refill', () => {
    const { truth } = simulate(home, { startSec: START, days: 30 })
    for (let i = 1; i < truth.length; i++) expect(truth[i]).toBeLessThanOrEqual(truth[i - 1])
  })
})

describe('estimate', () => {
  const run = simulate(home, { startSec: START, days: 20 })
  const a = analyse(run, home.tareKg, home.capacityKg)

  it('tracks the true gas level within 50 g on average', () => {
    expect(mean(a.remaining.map((kg, i) => Math.abs(kg - run.truth[i])))).toBeLessThan(0.05)
  })
  it('measures daily use close to the truth, where summing every drop does not', () => {
    const use = dailyUse(a, START + 20 * DAY_S)
    const truePerDay = (run.truth[0] - run.truth[run.truth.length - 1]) / 20
    expect(use).toHaveLength(20)
    expect(Math.abs(mean(use.map((d) => d.kg)) - truePerDay)).toBeLessThan(0.02)

    const clean = a.net.filter((x) => !Number.isNaN(x))
    let naive = 0
    for (let i = 1; i < clean.length; i++) naive += Math.max(0, clean[i - 1] - clean[i])
    expect(naive / 20).toBeGreaterThan(truePerDay * 3)
  })
  it('rejects leaning and does not call it a swap', () => {
    run.lean.forEach((lean, i) => lean && expect(a.net[i]).toBeNaN())
    expect(a.changes.every((c) => c.kind === 'disturbance')).toBe(true)
  })
  it('spots a cylinder swap and excludes it from use', () => {
    const at = START + 10 * DAY_S + 9 * 3600
    const swapped = analyse(swapCylinder(run, home, at), home.tareKg, home.capacityKg)
    const refills = swapped.changes.filter((c) => c.kind === 'refill')
    expect(refills).toHaveLength(1)
    expect(Math.abs(refills[0].at - at)).toBeLessThanOrEqual(900)
    expect(Math.max(...dailyUse(swapped, START + 20 * DAY_S).map((d) => d.kg))).toBeLessThan(2.5)
  })
  it('counts gas cooked during a power cut as use, not as a sudden drop', () => {
    const from = START + 5 * DAY_S + 6 * 3600
    const keep = run.t.map((t) => t < from || t > from + 15 * 3600)
    const cut = <T,>(x: T[]) => x.filter((_, i) => keep[i])
    const whole = dailyUse(a, START + 7 * DAY_S)[5].kg
    const heavy = run.gross.map((g, i) => (run.t[i] > from ? g - 1.5 : g)) // a big cooking day on top
    const b = analyse({ t: cut(run.t), gross: cut(heavy), temp: cut(run.temp) }, home.tareKg, home.capacityKg)
    expect(b.changes.filter((c) => c.kind !== 'disturbance')).toHaveLength(0)
    expect(dailyUse(b, START + 7 * DAY_S)[5].kg).toBeCloseTo(whole + 1.5, 1)
  })
  it('clamps to zero and to capacity', () => {
    const flat = (gross: number) => analyse({ t: [0, 300, 600], gross: [gross, gross, gross], temp: [null, null, null] }, 14, 12.5).remaining[2]
    expect(flat(13)).toBe(0)
    expect(flat(40)).toBe(12.5)
  })
})

describe('forecast', () => {
  it('gives 12 days for 6 usable kg at a constant 0.5 kg/day', () => {
    const f = forecast(6.2, Array(10).fill(0.5), START)!
    expect(f.p50).toBeCloseTo(12, 5)
  })
  it('always orders P10 <= P50 <= P90', () => {
    for (let s = 0; s < 50; s++) {
      const r = makeRng(s)
      const f = forecast(1 + r() * 13, Array.from({ length: 1 + Math.floor(r() * 30) }, () => 0.05 + r()), START)!
      expect(f.p10).toBeLessThanOrEqual(f.p50)
      expect(f.p50).toBeLessThanOrEqual(f.p90)
    }
  })
  it('flags low confidence under 3 days and refuses with no use', () => {
    expect(forecast(6, [0.4, 0.5], START)!.lowConfidence).toBe(true)
    expect(forecast(6, [], START)).toBeNull()
    expect(forecast(6, [0, 0, 0, 0], START)).toBeNull()
  })
  it('orders sooner when delivery is slower', () => {
    const f = forecast(2.2, [0.4, 0.5, 0.6, 0.5, 0.4], START)! // about 4 days left
    expect(shouldOrder(f, { leadHours: 12, marginHours: 0, alpha: 0.1, cover: 1 })).toBe(false)
    expect(shouldOrder(f, { leadHours: 120, marginHours: 0, alpha: 0.1, cover: 1 })).toBe(true)
    expect(chanceEmptyWithin(f, 0)).toBe(0)
  })
  it('orders while the gas would still last the wait at twice normal use', () => {
    const f = forecast(12, Array(20).fill(0.4), START)! // a perfectly steady kitchen, so the risk check alone would wait
    const at = f.asOf + orderInDays(f, DEFAULT_POLICY) * DAY_S
    const left = f.remainingKg - 0.2 - ((at - START) / DAY_S) * f.ratePerDay
    expect(left / (2 * f.ratePerDay)).toBeCloseTo(2.5, 5)
  })
  it('keeps counting down while the scale is silent', () => {
    const f = forecast(4, [0.4, 0.5, 0.6, 0.5, 0.4], START)!
    const later = ageForecast(f, 3)
    expect(later.p50).toBeCloseTo(f.p50 - 3, 5)
    expect(orderInDays(later, DEFAULT_POLICY)).toBeCloseTo(orderInDays(f, DEFAULT_POLICY) - 3, 5)
    expect(shouldOrder(ageForecast(f, 30), DEFAULT_POLICY)).toBe(true)
  })
})

describe('signal filter', () => {
  it('meets the bench targets on simulated noise', () => {
    const s = evaluateSignal(0.015)
    expect(s.filteredStdKg).toBeLessThan(0.02)
    expect(s.filteredStdKg).toBeLessThan(s.rawStdKg)
    expect(s.tapShiftKg).toBeLessThan(0.05)
    expect(s.leanFlagged).toBe(s.leanTrials)
    expect(s.settleS).toBeLessThan(5)
  })
})

describe('buffer and calibration', () => {
  it('survives short outages and loses the oldest readings in long ones', () => {
    expect(simulateOutage('network', 2, 5).lost).toBe(0)
    expect(simulateOutage('network', 60, 5)).toEqual({ produced: 720, delivered: 500, lost: 220 })
    expect(bufferMinutes(60)).toBe(500)
  })
  it('needs five masses and 50 g to pass', () => {
    const pts = [0, 1, 5, 10, 20].map((m) => ({ expectedKg: m, measuredKg: m + 0.02 }))
    expect(assessCalibration(pts)!.pass).toBe(true)
    expect(assessCalibration(pts.slice(0, 4))!.pass).toBe(false)
    expect(assessCalibration([...pts, { expectedKg: 15, measuredKg: 15.06 }])!.pass).toBe(false)
  })
})

describe('evaluation', () => {
  it('is reproducible', () => {
    const o = { ...DEFAULT_EVAL, seeds: 2 }
    expect(evaluate(o)).toEqual(evaluate(o))
  })
  it('v2 beats v1 on error and on honesty of its range', () => {
    const run = (method: 'v1' | 'v2') => evaluate({ ...DEFAULT_EVAL, seeds: 20, method }).overall
    const [v1, v2] = [run('v1'), run('v2')]
    expect(v2.maeHours).toBeLessThan(v1.maeHours)
    expect(Math.abs(v2.coverage - 0.8)).toBeLessThan(Math.abs(v1.coverage - 0.8))
  })
})
