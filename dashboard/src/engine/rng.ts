/** Seeded random numbers, so every simulation and evaluation can be reproduced exactly. */
export type Rng = () => number

export function makeRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const uniform = (r: Rng, lo: number, hi: number) => lo + (hi - lo) * r()

export function normal(r: Rng, sd = 1): number {
  const u = Math.max(r(), 1e-12)
  return sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r())
}
