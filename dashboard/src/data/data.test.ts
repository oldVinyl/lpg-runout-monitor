import { describe, expect, it } from 'vitest'
import { parseCalibration, parseTrack, trackToCsv } from './csv'
import { DeviceLog, pack, parseTelemetry, parseTopic, thin, unpack, type Telemetry } from './telemetry'

const msg = (seq: number, ts = seq * 5): Telemetry => ({ deviceId: 'rig-01', ts, seq, grossKg: 1, filteredKg: 1, stable: true, event: false, tempC: null, sim: false })

describe('telemetry', () => {
  it('accepts the documented payload', () => {
    const m = parseTelemetry('rig-01', '{"deviceId":"rig-01","ts":1767225600,"seq":123,"raw":845123,"grossKg":21.432,"filteredKg":21.418,"stable":true,"tempC":28.4,"sim":false}')
    expect(m).toMatchObject({ seq: 123, filteredKg: 21.418, stable: true, event: false, sim: false })
  })
  it('rejects junk without throwing', () => {
    for (const bad of ['', 'null', '[]', '{"ts":"now"}', '{"ts":1,"seq":1,"filteredKg":null}']) expect(parseTelemetry('x', bad)).toBeNull()
    expect(parseTopic('lpg/../telemetry')).toBeNull()
    expect(parseTopic('lpg/rig-01/telemetry')).toEqual({ deviceId: 'rig-01', kind: 'telemetry' })
  })
  it('counts gaps, then clears them when buffered readings arrive late', () => {
    const d = new DeviceLog()
    ;[1, 2, 5].forEach((s) => d.add(msg(s), 0))
    expect(d.missing).toBe(2)
    ;[3, 4, 4].forEach((s) => d.add(msg(s), 0))
    expect(d.missing).toBe(0)
    expect(d.duplicates).toBe(1)
    expect(d.history.map((m) => m.seq)).toEqual([1, 2, 3, 4, 5])
  })
  it('keeps weeks of history small, and restores it', () => {
    const long = Array.from({ length: 60 * 1440 }, (_, i) => ({ ...msg(i, i * 60), filteredKg: 20 - i / 10000 })) // 60 days, one a minute
    const kept = thin(long)
    expect(kept.at(-1)).toEqual(long.at(-1))
    expect(kept.length).toBeLessThan(1441 + 45 * 288 + 1)
    const saved = JSON.stringify(pack(long))
    expect(saved.length).toBeLessThan(400_000)
    const back = unpack('rig-01', JSON.parse(saved))
    expect(back[0].ts).toBeGreaterThanOrEqual(15 * 86400 - 60)
    expect(back.at(-1)!.filteredKg).toBeCloseTo(20 - 8.64, 1)
    expect(unpack('rig-01', [{ ts: 1 }])).toEqual([]) // the older format
    const d = new DeviceLog()
    d.history = back
    d.add({ ...msg(7, back[3].ts), filteredKg: 5 }, 0)
    expect(d.history).toHaveLength(back.length)
  })
  it('treats a restart as a new session', () => {
    const d = new DeviceLog()
    d.add(msg(5000), 0)
    d.add(msg(1, 30000), 0)
    expect(d.missing).toBe(0)
  })
})

describe('csv', () => {
  it('round-trips a recording', () => {
    const t = { t: Array.from({ length: 12 }, (_, i) => 1700000000 + i * 60), gross: Array(12).fill(20.5), temp: Array(12).fill(28) }
    expect(parseTrack(trackToCsv(t))).toEqual(t)
  })
  it('explains what is wrong', () => {
    expect(() => parseTrack('a,b\n1,2')).toThrow(/ts/)
    expect(() => parseCalibration('')).toThrow(/empty/)
    expect(parseCalibration('Expected kg,Measured kg\n5,5.02\n')).toEqual([{ expectedKg: 5, measuredKg: 5.02 }])
  })
})
