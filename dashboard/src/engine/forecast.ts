/**
 * Run-out forecast: exponential smoothing for the daily rate, then a bootstrap of past
 * surprises to get a range instead of a single date (docs/decisions.md).
 *
 * Two versions, so the evaluation can compare them:
 *
 *   v1  the original design: alpha fixed at 0.3, and every simulated future shares one rate.
 *       It is overconfident. Alpha 0.3 remembers about six days, so the rate jumps around,
 *       and the range ignores that the rate itself might be wrong.
 *
 *   v2  (default) starts as a plain average and forgets slowly (alpha 0.1). Surprises are
 *       measured one day ahead. Each future also draws its own rate, and three "typical
 *       kitchen" surprises are mixed in so a few quiet days don't look like certainty.
 */
import { makeRng } from './rng'
import { mean, quantile } from './stats'
import { DAY_S, EMPTY_KG } from './usage'

export const FORECAST = { alpha: 0.3, paths: 1000, minDays: 3, maxDays: 365 }

export type Method = 'v1' | 'v2'

export interface Forecast {
  asOf: number
  remainingKg: number
  ratePerDay: number
  days: Float64Array // sorted days-to-empty, one per simulated future
  p10: number // days from asOf
  p50: number
  p90: number
  lowConfidence: boolean
  historyDays: number
}

interface RateModel {
  level: number // expected kg per day
  residuals: number[] // past daily surprises, kg
  infoDays: number // how many days of evidence the level is worth
}

function fixedRate(daily: number[], alpha: number): RateModel {
  let level = mean(daily.slice(0, 3))
  const residuals: number[] = []
  for (const kg of daily) {
    residuals.push(kg - level)
    level += alpha * (kg - level)
  }
  return { level, residuals, infoDays: Infinity }
}

/** Starts as a plain average and only begins to forget once 1/n drops below alpha. */
function smoothAhead(daily: number[], alpha: number): RateModel {
  let level = daily[0]
  const residuals: number[] = []
  for (let i = 1; i < daily.length; i++) {
    residuals.push(daily[i] - level)
    level += Math.max(alpha, 1 / (i + 1)) * (daily[i] - level)
  }
  return { level, residuals, infoDays: Math.round(Math.min(daily.length, (2 - alpha) / alpha)) }
}

const V2_ALPHA = 0.1
const TYPICAL_SURPRISES = [-0.5, 0, 0.5] // as a share of the daily rate

function steadyRate(daily: number[]): RateModel {
  const m = smoothAhead(daily, V2_ALPHA)
  // Centre the surprises: any average drift is already in the level, so leaving it here counts it twice.
  const drift = mean(m.residuals)
  return { ...m, residuals: [...m.residuals.map((x) => x - drift), ...TYPICAL_SURPRISES.map((f) => f * m.level)] }
}

/** A player that acts out one possible future per call and returns the days until empty. Pass `trace` to record it. */
export function futures(remainingKg: number, daily: number[], method: Method = 'v2', seed = 1) {
  if (!daily.length) return null
  const lowConfidence = daily.length < FORECAST.minDays
  let { level, residuals, infoDays } = method === 'v1' ? fixedRate(daily, FORECAST.alpha) : steadyRate(daily)
  if (lowConfidence) {
    level = mean(daily)
    residuals = [-0.6, -0.3, 0, 0.3, 0.6].map((f) => f * level) // deliberately wide until we know the kitchen
    infoDays = daily.length
  }
  if (level <= 1e-3) return null // nobody is cooking, so there is no date to give

  const r = makeRng(seed)
  const usable = Math.max(0, remainingKg - EMPTY_KG)
  const surprise = () => residuals[Math.floor(r() * residuals.length)]
  const play = (trace?: [number, number][]) => {
    let rate = level
    if (method === 'v2') {
      let sum = 0
      for (let k = 0; k < infoDays; k++) sum += surprise()
      rate = Math.max(level * 0.1, level + sum / infoDays)
    }
    let gas = usable
    let d = 0
    trace?.push([0, gas])
    while (d < FORECAST.maxDays) {
      const use = Math.max(0, rate + surprise())
      if (use >= gas) {
        d += use > 0 ? gas / use : 0
        trace?.push([d, 0])
        break
      }
      gas -= use
      d++
      trace?.push([d, gas])
    }
    return d
  }
  return { level, lowConfidence, play }
}

export function forecast(remainingKg: number, daily: number[], asOf: number, method: Method = 'v2', paths = FORECAST.paths, seed = 1): Forecast | null {
  const future = futures(remainingKg, daily, method, seed)
  if (!future) return null
  const days = Float64Array.from({ length: paths }, () => future.play()).sort()
  return {
    asOf,
    remainingKg,
    ratePerDay: future.level,
    days,
    p10: quantile(days, 0.1),
    p50: quantile(days, 0.5),
    p90: quantile(days, 0.9),
    lowConfidence: future.lowConfidence,
    historyDays: daily.length,
  }
}

/** Share of simulated futures that are empty within `days`. */
export function chanceEmptyWithin(f: Forecast, days: number): number {
  let lo = 0
  let hi = f.days.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (f.days[mid] <= days) lo = mid + 1
    else hi = mid
  }
  return lo / f.days.length
}

export interface Policy {
  leadHours: number // how long the depot takes to deliver
  marginHours: number // extra time in case it is late
  alpha: number // accepted chance of running out first
  cover: number // the gas left must also last the wait at this many times normal use
}

export const DEFAULT_POLICY: Policy = { leadHours: 48, marginHours: 12, alpha: 0.05, cover: 2 }

export const waitDays = (p: Policy) => (p.leadHours + p.marginHours) / 24

/**
 * Latest sensible time to order, in days from asOf (0 or less means now). Whichever comes first:
 *   - the chance of running out during the wait reaches alpha
 *   - the gas left would no longer last the wait at `cover` times normal use
 * The second check is there because the forecast only knows the surprises it has already seen.
 */
export function orderInDays(f: Forecast, p: Policy): number {
  const byRisk = quantile(f.days, p.alpha) - waitDays(p)
  const byCover = Math.max(0, f.remainingKg - EMPTY_KG) / f.ratePerDay - p.cover * waitDays(p)
  return Math.min(byRisk, byCover)
}

export const shouldOrder = (f: Forecast, p: Policy) => orderInDays(f, p) <= 0

/** A scale that has gone quiet doesn't stop the cooking: assume normal use since the last reading. */
export function ageForecast(f: Forecast, elapsedDays: number): Forecast {
  const less = (d: number) => Math.max(0, d - elapsedDays)
  return {
    ...f,
    asOf: f.asOf + elapsedDays * DAY_S,
    remainingKg: Math.max(EMPTY_KG, f.remainingKg - f.ratePerDay * elapsedDays),
    days: f.days.map(less),
    p10: less(f.p10),
    p50: less(f.p50),
    p90: less(f.p90),
  }
}
