/** Checks every MQTT message before the dashboard trusts it. Format: docs/decisions.md. */
export interface Telemetry {
  deviceId: string
  ts: number
  seq: number
  grossKg: number // calibrated but unfiltered
  filteredKg: number
  stable: boolean
  event: boolean
  tempC: number | null
  sim: boolean
}

export function parseTopic(topic: string): { deviceId: string; kind: string } | null {
  const m = /^lpg\/([\w-]{1,40})\/(telemetry|status)$/.exec(topic)
  return m && { deviceId: m[1], kind: m[2] }
}

export function parseTelemetry(deviceId: string, text: string): Telemetry | null {
  let o: Record<string, unknown>
  try {
    o = JSON.parse(text)
  } catch {
    return null
  }
  const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x)
  if (!o || typeof o !== 'object' || !num(o.ts) || !num(o.seq) || !num(o.filteredKg)) return null
  return {
    deviceId,
    ts: o.ts as number,
    seq: o.seq as number,
    filteredKg: o.filteredKg as number,
    grossKg: num(o.grossKg) ? (o.grossKg as number) : (o.filteredKg as number),
    stable: o.stable !== false,
    event: o.event === true,
    tempC: num(o.tempC) ? (o.tempC as number) : null,
    sim: o.sim === true,
  }
}

const GAP_S = 300
const KEEP_DAYS = 45

/** Full detail for the last day, one reading per 5 minutes before that, nothing older than 45 days. */
export function thin(history: Telemetry[], detailS = 86400): Telemetry[] {
  const end = history.at(-1)?.ts ?? 0
  let last = -Infinity
  return history.filter((m) => {
    if (m.ts < end - KEEP_DAYS * 86400) return false
    if (m.ts >= end - detailS) return true
    if (m.ts - last < GAP_S || !m.stable || m.event) return false
    last = m.ts
    return true
  })
}

/** A compact copy for the browser's storage: about 250 KB for a month, so several scales fit. */
export const pack = (history: Telemetry[]) => ({
  sim: history.at(-1)?.sim ?? false,
  rows: thin(history, 0).map((m) => [m.ts, Math.round(m.filteredKg * 1000), m.tempC]),
})

export function unpack(deviceId: string, saved: unknown): Telemetry[] {
  const s = saved as { sim?: boolean; rows?: [number, number, number | null][] } | null
  if (!Array.isArray(s?.rows)) return []
  return s.rows.map(([ts, g, tempC]) => ({ deviceId, ts, seq: -1, grossKg: g / 1000, filteredKg: g / 1000, stable: true, event: false, tempC, sim: s.sim === true }))
}

/** Per-device bookkeeping. Buffered readings can arrive late, so history is kept sorted by time. */
export class DeviceLog {
  online: boolean | null = null
  last: Telemetry | null = null
  lastArrival = 0
  received = 0
  duplicates = 0
  rejected = 0
  history: Telemetry[] = [] // every reading for the last day, then one per 5 minutes
  private seen = new Set<number>()
  private lowest = Infinity
  private highest = -Infinity

  add(m: Telemetry, arrivedAt: number) {
    // A restart begins counting again; treat that as a new session, not as thousands of gaps.
    if (this.last && m.seq < this.highest - 600 && m.ts >= this.last.ts) this.resetSequence()
    if (this.seen.has(m.seq)) {
      this.duplicates++
      return
    }
    this.seen.add(m.seq)
    this.lowest = Math.min(this.lowest, m.seq)
    this.highest = Math.max(this.highest, m.seq)
    this.received++
    this.lastArrival = arrivedAt
    let i = this.history.length
    while (i > 0 && this.history[i - 1].ts > m.ts) i--
    if (this.history[i - 1]?.ts === m.ts) this.history[i - 1] = m // already restored from a saved copy
    else this.history.splice(i, 0, m)
    if (this.history.length > 40000) this.history = thin(this.history)
    this.last = this.history[this.history.length - 1]
  }

  /** Sequence numbers that never arrived. */
  get missing() {
    return this.seen.size ? this.highest - this.lowest + 1 - this.seen.size : 0
  }

  private resetSequence() {
    this.seen.clear()
    this.lowest = Infinity
    this.highest = -Infinity
  }
}
