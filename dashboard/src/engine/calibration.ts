import { mean } from './stats'

export interface CalPoint {
  expectedKg: number
  measuredKg: number
}

export interface CalResult {
  slope: number
  intercept: number
  maxErrorKg: number
  meanAbsErrorKg: number
  masses: number // distinct reference masses
  pass: boolean
}

export const CAL_TARGET_KG = 0.05
export const CAL_MIN_MASSES = 5

export function assessCalibration(points: CalPoint[]): CalResult | null {
  if (points.length < 2) return null
  const xs = points.map((p) => p.expectedKg)
  const ys = points.map((p) => p.measuredKg)
  const mx = mean(xs)
  const my = mean(ys)
  const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0)
  const sxy = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0)
  const slope = sxx ? sxy / sxx : NaN
  const errors = points.map((p) => Math.abs(p.measuredKg - p.expectedKg))
  const masses = new Set(xs).size
  const maxErrorKg = Math.max(...errors)
  return {
    slope,
    intercept: my - slope * mx,
    maxErrorKg,
    meanAbsErrorKg: mean(errors),
    masses,
    pass: maxErrorKg <= CAL_TARGET_KG && masses >= CAL_MIN_MASSES,
  }
}
