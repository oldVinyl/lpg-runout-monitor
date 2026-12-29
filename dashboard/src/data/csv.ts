import type { CalPoint } from '../engine/calibration'
import type { Track } from '../engine/usage'

const rows = (text: string) =>
  text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(/[,;\t]/).map((x) => x.trim().replace(/^"|"$/g, '')))

const column = (head: string[], ...names: string[]) => head.findIndex((h) => names.includes(h.toLowerCase().replace(/[^a-z]/g, '')))

/** Reads a recording. Needs a time column and a weight column; anything else is optional. */
export function parseTrack(text: string): Track {
  const [head, ...body] = rows(text)
  if (!head) throw new Error('The file is empty.')
  const ti = column(head, 'ts', 'time', 'timestamp')
  const gi = column(head, 'filteredkg', 'filtered', 'grosskg', 'weightkg', 'weight', 'kg')
  const ci = column(head, 'tempc', 'temp', 'temperature')
  if (ti < 0 || gi < 0) throw new Error('The first row needs a "ts" column and a "filteredKg" column.')
  const points = body
    .map((r) => {
      const n = Number(r[ti])
      const t = Number.isFinite(n) ? (n > 1e11 ? n / 1000 : n) : Date.parse(r[ti]) / 1000
      return { t, g: r[gi] === '' ? NaN : Number(r[gi]), c: ci >= 0 && r[ci] ? Number(r[ci]) : null }
    })
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.g))
    .sort((a, b) => a.t - b.t)
  if (points.length < 10) throw new Error(`Only ${points.length} readable rows. A recording needs at least 10.`)
  return { t: points.map((p) => p.t), gross: points.map((p) => p.g), temp: points.map((p) => p.c) }
}

export const trackToCsv = (t: Track, until = Infinity) =>
  ['ts,filteredKg,tempC', ...t.t.flatMap((x, i) => (x <= until ? [`${Math.round(x)},${t.gross[i].toFixed(4)},${t.temp[i]?.toFixed(2) ?? ''}`] : []))].join('\n')

export function parseCalibration(text: string): CalPoint[] {
  const [head, ...body] = rows(text)
  if (!head) throw new Error('The file is empty.')
  const e = column(head, 'expectedkg', 'expected')
  const m = column(head, 'measuredkg', 'measured')
  if (e < 0 || m < 0) throw new Error('The first row needs "expectedKg" and "measuredKg" columns.')
  const pts = body.filter((r) => r[e] && r[m]).map((r) => ({ expectedKg: Number(r[e]), measuredKg: Number(r[m]) })).filter((p) => Number.isFinite(p.expectedKg) && Number.isFinite(p.measuredKg))
  if (!pts.length) throw new Error('No readable rows in that file.')
  return pts
}

export const calibrationToCsv = (pts: CalPoint[]) => ['expectedKg,measuredKg', ...pts.map((p) => `${p.expectedKg},${p.measuredKg.toFixed(4)}`)].join('\n')

export function download(name: string, text: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
