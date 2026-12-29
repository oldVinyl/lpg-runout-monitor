export const mean = (a: ArrayLike<number>) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i]
  return a.length ? s / a.length : NaN
}

export const std = (a: ArrayLike<number>) => {
  const m = mean(a)
  let s = 0
  for (let i = 0; i < a.length; i++) s += (a[i] - m) ** 2
  return a.length > 1 ? Math.sqrt(s / (a.length - 1)) : 0
}

export function median(a: number[]): number {
  if (!a.length) return NaN
  const s = [...a].sort((x, y) => x - y)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Quantile of an already sorted array, with linear interpolation. */
export function quantile(sorted: ArrayLike<number>, q: number): number {
  if (!sorted.length) return NaN
  const p = (sorted.length - 1) * q
  const i = Math.floor(p)
  const next = sorted[Math.min(i + 1, sorted.length - 1)]
  return sorted[i] + (next - sorted[i]) * (p - i)
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
