/** Scores the whole pipeline against the simulator, where the true answer is known. */
import { analyse, dailyUse, indexAt } from './estimate'
import { chanceEmptyWithin, DEFAULT_POLICY, forecast, shouldOrder, waitDays, type Method, type Policy } from './forecast'
import { mean, std } from './stats'
import { makeRng } from './rng'
import { SignalFilter, SignalSource } from './signal'
import { DAY_S, simulate, type Customer, type Profile } from './usage'

export interface ScenarioSpec {
  id: string
  name: string
  profile: Profile
  capacityKg: number
  tareKg: number
}

export const SCENARIOS: ScenarioSpec[] = [
  { id: 'sim-01', name: 'Household, 6 kg', profile: 'household', capacityKg: 6, tareKg: 8.2 },
  { id: 'sim-02', name: 'Household, 12.5 kg', profile: 'household', capacityKg: 12.5, tareKg: 14.1 },
  { id: 'sim-03', name: 'Chop bar, 14.5 kg', profile: 'chopbar', capacityKg: 14.5, tareKg: 15.6 },
]

export interface EvalOptions {
  seeds: number
  policy: Policy
  thresholdPct: number // the fixed-threshold method being compared against
  earlyDays: number // a delivery this many days before run-out counts as too early
  noiseKg: number
  method: Method
  seedBase: number // development used 90000; reported results use 500000, never looked at while tuning
}

export const DEFAULT_EVAL: EvalOptions = { seeds: 60, policy: DEFAULT_POLICY, thresholdPct: 20, earlyDays: 4, noiseKg: 0.015, method: 'v2', seedBase: 500000 }

export interface ForecastRecord {
  scenario: string
  seed: number
  daysLeft: number // true days to run-out when the forecast was made
  errorHours: number // predicted P50 minus truth; positive means it promised too much time
  pit: number // share of simulated futures that ended before the truth
  widthHours: number // P10 to P90
}

export interface PolicyScore {
  runs: number
  ranOut: number
  early: number
  onTime: number
  gasLeftPct: number // average gas still in the cylinder when the delivery arrives
}

/** One setting of an ordering rule. Sweeping settings keeps the comparison with the baseline fair. */
export interface SweepPoint extends PolicyScore {
  setting: number
}

export interface ScenarioResult {
  id: string
  name: string
  forecasts: number
  maeHours: number
  biasHours: number
  coverage: number
  widthHours: number
  weightMaeKg: number
  fixed: PolicyScore
  smart: PolicyScore
}

export interface EvalResult {
  options: EvalOptions
  scenarios: ScenarioResult[]
  overall: ScenarioResult
  sweep: { fixed: SweepPoint[]; smart: SweepPoint[] }
  riskOnly: PolicyScore // the first ordering rule: 10% risk, no heavy-cooking check
  late: { hours: number; fixed: PolicyScore; smart: PolicyScore }[] // deliveries slower than promised
  byHorizon: { label: string; maeHours: number; n: number }[]
  reliability: { nominal: number; observed: number }[]
  events: { leans: number; caught: number; falseAlarms: number; readings: number; swaps: number; swapsCaught: number; swapFalse: number }
  signal: { rawStdKg: number; filteredStdKg: number; tapShiftKg: number; leanFlagged: number; leanTrials: number; settleS: number }
  example: { t: number[]; truth: number[]; p10: number[]; p50: number[]; p90: number[] }
}

const EVAL_START = Date.UTC(2027, 0, 4) / 1000 // a Monday, fixed so results never depend on today's date

const SWEEP_PCT = [10, 15, 20, 30, 40, 50, 60]
const SWEEP_COVER = [1, 1.5, 1.75, 2, 2.25, 2.5]
const LATE_HOURS = [0, 12, 24]

const blankPolicy = (): PolicyScore => ({ runs: 0, ranOut: 0, early: 0, onTime: 0, gasLeftPct: 0 })

function scorePolicy(s: PolicyScore, orderAt: number | null, runoutAt: number, o: EvalOptions, gasAt: (t: number) => number, lateHours = 0) {
  s.runs++
  const arrives = orderAt === null ? Infinity : orderAt + (o.policy.leadHours + lateHours) * 3600
  if (arrives > runoutAt) {
    s.ranOut++
    return
  }
  if (runoutAt - arrives > o.earlyDays * DAY_S) s.early++
  else s.onTime++
  s.gasLeftPct += gasAt(arrives)
}

const finishPolicy = (s: PolicyScore): PolicyScore => ({ ...s, gasLeftPct: s.gasLeftPct / Math.max(1, s.runs - s.ranOut) })

function summarise(id: string, name: string, rec: ForecastRecord[], weightErr: number[], fixed: PolicyScore, smart: PolicyScore): ScenarioResult {
  return {
    id,
    name,
    forecasts: rec.length,
    maeHours: mean(rec.map((r) => Math.abs(r.errorHours))),
    biasHours: mean(rec.map((r) => r.errorHours)),
    coverage: mean(rec.map((r) => (r.pit >= 0.1 && r.pit <= 0.9 ? 1 : 0))),
    widthHours: mean(rec.map((r) => r.widthHours)),
    weightMaeKg: mean(weightErr),
    fixed: finishPolicy(fixed),
    smart: finishPolicy(smart),
  }
}

export function evaluate(o: EvalOptions = DEFAULT_EVAL, onProgress?: (done: number, total: number) => void): EvalResult {
  const all: ForecastRecord[] = []
  const allErr: number[] = []
  const totalFixed = blankPolicy()
  const totalSmart = blankPolicy()
  const events = { leans: 0, caught: 0, falseAlarms: 0, readings: 0, swaps: 0, swapsCaught: 0, swapFalse: 0 }
  const sweepFixed = SWEEP_PCT.map(blankPolicy)
  const sweepSmart = SWEEP_COVER.map(blankPolicy)
  const riskOnly = blankPolicy()
  const late = LATE_HOURS.map((hours) => ({ hours, fixed: blankPolicy(), smart: blankPolicy() }))
  const wait = waitDays(o.policy)
  let example: EvalResult['example'] = { t: [], truth: [], p10: [], p50: [], p90: [] }

  const scenarios = SCENARIOS.map((spec, si) => {
    const rec: ForecastRecord[] = []
    const err: number[] = []
    const fixed = blankPolicy()
    const smart = blankPolicy()
    for (let k = 0; k < o.seeds; k++) {
      const c: Customer = { ...spec, area: '', seed: o.seedBase * (si + 1) + k * 7919 }
      const start = EVAL_START + (k % 7) * DAY_S // new cylinders arrive on every day of the week
      const run = simulate(c, { startSec: start, days: 120, stopAtRunout: true, noiseKg: o.noiseKg })
      const runoutAt = run.runoutAt
      if (runoutAt === null) continue
      const a = analyse(run, c.tareKg, c.capacityKg)

      for (let i = 0; i < run.t.length; i += 12) err.push(Math.abs(a.remaining[i] - run.truth[i]))
      const rejected = new Set(a.changes.filter((x) => x.kind === 'disturbance').map((x) => x.at))
      run.t.forEach((t, i) => {
        if (run.lean[i]) {
          events.leans++
          if (Number.isNaN(a.net[i])) events.caught++
        } else if (rejected.has(t)) events.falseAlarms++
      })
      events.readings += run.t.length
      events.swapFalse += a.changes.filter((x) => x.kind !== 'disturbance').length

      // Fixed threshold: the first reading at or below X percent.
      const fi = a.remaining.findIndex((kg) => kg <= (o.thresholdPct / 100) * c.capacityKg)
      const gasAt = (t: number) => (100 * run.truth[Math.max(0, indexAt(run.t, t))]) / c.capacityKg
      scorePolicy(fixed, fi < 0 ? null : run.t[fi], runoutAt, o, gasAt)
      scorePolicy(totalFixed, fi < 0 ? null : run.t[fi], runoutAt, o, gasAt)

      SWEEP_PCT.forEach((pct, j) => {
        const i = a.remaining.findIndex((kg) => kg <= (pct / 100) * c.capacityKg)
        scorePolicy(sweepFixed[j], i < 0 ? null : run.t[i], runoutAt, o, gasAt)
      })

      // Forecasts: scored once a day; the ordering rule is checked every 3 hours,
      // skipping checks while there is far too much gas for any rule here to fire.
      let orderAt: number | null = null
      const sweepAt = SWEEP_COVER.map((): number | null => null)
      let riskOnlyAt: number | null = null
      let use: number[] = []
      let usedDay = -1
      for (let t = start + DAY_S; t < runoutAt; t += DAY_S / 8) {
        const day = (t - start) / DAY_S
        if (Math.floor(day) !== usedDay) {
          usedDay = Math.floor(day)
          use = dailyUse(a, t).map((d) => d.kg)
        }
        const scored = day >= 3 && Number.isInteger(day)
        const left = a.remaining[indexAt(run.t, t)]
        if (!scored && left > 4 * wait * mean(use)) continue
        const f = forecast(left, use, t, o.method, 400, c.seed)
        if (!f) continue
        if (orderAt === null && shouldOrder(f, o.policy)) orderAt = t
        if (riskOnlyAt === null && shouldOrder(f, { ...o.policy, alpha: 0.1, cover: 0 })) riskOnlyAt = t
        SWEEP_COVER.forEach((cover, j) => {
          if (sweepAt[j] === null && shouldOrder(f, { ...o.policy, cover })) sweepAt[j] = t
        })
        if (scored) {
          const daysLeft = (runoutAt - t) / DAY_S
          rec.push({
            scenario: spec.id,
            seed: k,
            daysLeft,
            errorHours: (f.p50 - daysLeft) * 24,
            pit: chanceEmptyWithin(f, daysLeft),
            widthHours: (f.p90 - f.p10) * 24,
          })
          if (si === 1 && k === 0) {
            example.t.push(day)
            example.truth.push(daysLeft)
            example.p10.push(f.p10)
            example.p50.push(f.p50)
            example.p90.push(f.p90)
          }
        }
      }
      SWEEP_COVER.forEach((_, j) => scorePolicy(sweepSmart[j], sweepAt[j], runoutAt, o, gasAt))
      scorePolicy(riskOnly, riskOnlyAt, runoutAt, o, gasAt)
      for (const l of late) {
        scorePolicy(l.fixed, fi < 0 ? null : run.t[fi], runoutAt, o, gasAt, l.hours)
        scorePolicy(l.smart, orderAt, runoutAt, o, gasAt, l.hours)
      }
      scorePolicy(smart, orderAt, runoutAt, o, gasAt)
      scorePolicy(totalSmart, orderAt, runoutAt, o, gasAt)

      // Swap detection: same kitchen, cylinder replaced after it empties.
      const swap = simulate(c, { startSec: start, days: Math.ceil((runoutAt - start) / DAY_S) + 2, noiseKg: o.noiseKg, autoRefillUntil: Infinity })
      const found = analyse(swap, c.tareKg, c.capacityKg).changes.filter((x) => x.kind === 'refill')
      events.swaps += swap.refills.length
      events.swapsCaught += swap.refills.filter((at) => found.some((f) => Math.abs(f.at - at) <= 900)).length

      onProgress?.(si * o.seeds + k + 1, SCENARIOS.length * o.seeds)
    }
    all.push(...rec)
    allErr.push(...err)
    return summarise(spec.id, spec.name, rec, err, fixed, smart)
  })

  const bins: [string, number, number][] = [
    ['Under 2 days', 0, 2],
    ['2 to 5 days', 2, 5],
    ['5 to 10 days', 5, 10],
    ['10 to 20 days', 10, 20],
    ['Over 20 days', 20, Infinity],
  ]
  return {
    options: o,
    scenarios,
    overall: summarise('all', 'All scenarios', all, allErr, totalFixed, totalSmart),
    sweep: {
      fixed: sweepFixed.map((x, j) => ({ ...finishPolicy(x), setting: SWEEP_PCT[j] })),
      smart: sweepSmart.map((x, j) => ({ ...finishPolicy(x), setting: SWEEP_COVER[j] })),
    },
    riskOnly: finishPolicy(riskOnly),
    late: late.map((l) => ({ hours: l.hours, fixed: finishPolicy(l.fixed), smart: finishPolicy(l.smart) })),
    byHorizon: bins.map(([label, lo, hi]) => {
      const inBin = all.filter((r) => r.daysLeft >= lo && r.daysLeft < hi)
      return { label, n: inBin.length, maeHours: mean(inBin.map((r) => Math.abs(r.errorHours))) }
    }),
    reliability: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map((q) => ({
      nominal: q,
      observed: mean(all.map((r) => (r.pit <= q ? 1 : 0))),
    })),
    events,
    signal: evaluateSignal(o.noiseKg),
    example,
  }
}

/** The four bench tests from the 22 Dec roadmap entry, run on a simulated 10 Hz signal. */
export function evaluateSignal(noiseKg: number, trials = 20): EvalResult['signal'] {
  const r = makeRng(7)
  const src = new SignalSource(r, 20, noiseKg)
  const filter = new SignalFilter()
  const raw: number[] = []
  const filtered: number[] = []
  for (let i = 0; i < 6000; i++) {
    const out = filter.push(src.next())
    if (i > 100) {
      raw.push(out.raw)
      filtered.push(out.filtered)
    }
  }

  let tapShiftKg = 0
  let leanFlagged = 0
  for (let k = 0; k < trials; k++) {
    src.disturb('tap')
    for (let i = 0; i < 100; i++) tapShiftKg = Math.max(tapShiftKg, Math.abs(filter.push(src.next()).filtered - 20))
    src.disturb('lean')
    let flagged = false
    for (let i = 0; i < 200; i++) flagged = filter.push(src.next()).event || flagged
    if (flagged) leanFlagged++
  }

  src.trueKg += 1
  let last = 0
  for (let i = 1; i <= 150; i++) if (Math.abs(filter.push(src.next()).filtered - src.trueKg) > 0.02) last = i
  return { rawStdKg: std(raw), filteredStdKg: std(filtered), tapShiftKg, leanFlagged, leanTrials: trials, settleS: (last + 1) / 10 }
}
