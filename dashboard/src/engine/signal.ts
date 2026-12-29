/**
 * The on-device filter from docs/decisions.md, running at 10 Hz:
 *   median of 11 -> EMA (alpha 0.1) -> `stable` flag -> `event` flag.
 * The ESP32 firmware should match this file; the tests are the reference.
 */
import { median, std } from './stats'
import { normal, uniform, type Rng } from './rng'

export const FILTER = {
  hz: 10,
  medianWindow: 11,
  emaAlpha: 0.1,
  stableWindow: 20,
  stableStdKg: 0.02,
  eventWindow: 30, // 3 s
  eventJumpKg: 0.5,
}

export interface FilterOutput {
  raw: number
  filtered: number
  stable: boolean
  event: boolean
}

export class SignalFilter {
  private samples: number[] = []
  private medians: number[] = []
  private ema: number | null = null

  push(raw: number): FilterOutput {
    this.samples.push(raw)
    if (this.samples.length > FILTER.medianWindow) this.samples.shift()
    const med = median(this.samples)

    this.medians.push(med)
    if (this.medians.length > FILTER.eventWindow) this.medians.shift()

    this.ema = this.ema === null ? med : this.ema + FILTER.emaAlpha * (med - this.ema)

    const recent = this.medians.slice(-FILTER.stableWindow)
    const stable = recent.length === FILTER.stableWindow && std(recent) < FILTER.stableStdKg
    const event = Math.max(...this.medians) - Math.min(...this.medians) > FILTER.eventJumpKg
    return { raw, filtered: this.ema, stable, event }
  }
}

export type Disturbance = 'tap' | 'lean' | 'burn'

/** A 10 Hz load-cell signal with noise plus whatever the visitor does to it. */
export class SignalSource {
  private active: { kind: Disturbance; left: number; total: number; size: number }[] = []
  constructor(
    private rng: Rng,
    public trueKg: number,
    public noiseKg = 0.015,
  ) {}

  disturb(kind: Disturbance) {
    const samples = kind === 'tap' ? 2 : kind === 'lean' ? 60 : 100
    const size = kind === 'tap' ? uniform(this.rng, 1.2, 2.2) : kind === 'lean' ? uniform(this.rng, 4, 6) : 0.05
    this.active.push({ kind, left: samples, total: samples, size })
  }

  next(): number {
    let extra = 0
    for (const d of this.active) {
      if (d.kind === 'burn') this.trueKg = Math.max(0, this.trueKg - d.size / d.total)
      else if (d.kind === 'tap') extra += d.left % 2 ? -d.size : d.size
      else extra += d.size * Math.min(1, (d.total - d.left + 1) / 4, d.left / 4)
      d.left--
    }
    this.active = this.active.filter((d) => d.left > 0)
    return this.trueKg + extra + normal(this.rng, this.noiseKg)
  }
}
