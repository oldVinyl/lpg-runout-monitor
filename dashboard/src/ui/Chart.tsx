/** One SVG chart: lines, bands and reference lines, with a crosshair, keyboard readout and table view. */
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'

import { onPaper, onRefit } from './printing'

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(640)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => setWidth(Math.max(240, Math.round(el.clientWidth)))
    fit() // before the first paint, so a phone never sees the desktop width
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    const off = onRefit(fit)
    return () => { ro.disconnect(); off() }
  }, [])
  return [ref, width] as const
}

export interface Series {
  name: string
  points: [number, number][]
  tone: 'blue' | 'red' | 'grey' | 'ink'
  dashed?: boolean
  scatter?: boolean // dots only, no joining line
  dots?: boolean
  labels?: string[] // direct label for each dot
  hideFromTip?: boolean
  faint?: boolean // one of many, drawn thin and see-through
}
export interface Band { name: string; points: [number, number, number][]; tone: 'blue' | 'red' } // x, low, high
export interface Mark { x: number; label: string; side?: 'start' | 'end' }
export interface Ref { y: number; label: string }

interface Props {
  height?: number
  x: [number, number]
  y: [number, number]
  series: Series[]
  bands?: Band[]
  marks?: Mark[]
  refs?: Ref[]
  xTicks?: number[]
  fmtX: (x: number) => string
  fmtTip?: (x: number) => string
  fmtY: (y: number) => string
  xLabel?: string
  yLabel?: string
  empty?: string
  legend?: boolean
  summary: string // for screen readers
}

export function ticks([lo, hi]: [number, number], n: number): number[] {
  const raw = (hi - lo) / n
  if (!(raw > 0)) return [lo]
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
  const out: number[] = []
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Number(v.toPrecision(12)))
  return out
}

export function timeTicks([lo, hi]: [number, number], n: number): number[] {
  const steps = [60, 300, 900, 3600, 10800, 21600, 43200, 86400, 172800, 432000, 604800, 1209600, 2592000]
  const step = steps.find((s) => (hi - lo) / s <= n) ?? 2592000
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v)
  return out
}

const nearest = (pts: [number, number][], x: number) => {
  let lo = 0
  let hi = pts.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (pts[mid][0] < x) lo = mid
    else hi = mid
  }
  return Math.abs(pts[lo][0] - x) <= Math.abs(pts[hi][0] - x) ? pts[lo] : pts[hi]
}

export function Chart(p: Props) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const clip = useId()
  const h = (p.height ?? 260) * (onPaper() ? 0.88 : 1)
  const m = { l: 46, r: 14, t: p.marks?.length ? 26 : 12, b: 28 }
  const sx = (x: number) => m.l + ((x - p.x[0]) / (p.x[1] - p.x[0] || 1)) * (w - m.l - m.r)
  const sy = (y: number) => h - m.b - ((y - p.y[0]) / (p.y[1] - p.y[0] || 1)) * (h - m.t - m.b)
  const path = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)} ${sy(y).toFixed(1)}`).join('')

  const inView = p.series.filter((s) => s.points.length)
  const readout = hover === null ? [] : inView.filter((s) => !s.hideFromTip).flatMap((s) => {
    const pt = nearest(s.points, hover)
    const reach = (p.x[1] - p.x[0]) * 0.03
    return Math.abs(pt[0] - hover) <= reach ? [{ s, pt }] : []
  })
  const at = readout[0]?.pt[0] ?? hover

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left
    const x = p.x[0] + ((px - m.l) / (w - m.l - m.r)) * (p.x[1] - p.x[0])
    setHover(x < p.x[0] || x > p.x[1] ? null : x)
  }
  const onKey = (e: KeyboardEvent) => {
    const d = { ArrowRight: 0.02, ArrowLeft: -0.02 }[e.key]
    if (!d) return
    e.preventDefault()
    e.stopPropagation()
    const span = p.x[1] - p.x[0]
    setHover((v) => Math.min(p.x[1], Math.max(p.x[0], (v ?? p.x[0] + span / 2) + d * span)))
  }
  const shown = [...inView.map((s) => ({ name: s.name, tone: s.tone, kind: s.dashed ? 'dash' : 'line' })), ...(p.bands ?? []).map((b) => ({ name: b.name, tone: b.tone, kind: 'area' }))]
  const allTicks = p.xTicks ?? ticks(p.x, w < 480 ? 4 : 8)
  const every = Math.max(1, Math.ceil((allTicks.length * 64) / w)) // room for each label
  const xt = allTicks.filter((_, i) => i % every === 0)

  return (
    <div className="chart" ref={ref}>
      {(p.legend ?? shown.length > 1) && (
        <ul className="legend">{shown.map((s) => <li key={s.name}><i className={`key ${s.kind} t-${s.tone}`} />{s.name}</li>)}</ul>
      )}
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={p.summary} tabIndex={0} onPointerMove={onMove} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)} onKeyDown={onKey}>
        <clipPath id={clip}><rect x={m.l} y={m.t - 6} width={Math.max(0, w - m.l - m.r)} height={h - m.t - m.b + 7} /></clipPath>
        {ticks(p.y, 4).map((y) => (
          <g key={y}><line className="grid" x1={m.l} x2={w - m.r} y1={sy(y)} y2={sy(y)} /><text className="tick" x={m.l - 8} y={sy(y) + 4} textAnchor="end">{p.fmtY(y)}</text></g>
        ))}
        {xt.map((x) => <text key={x} className="tick" x={sx(x)} y={h - m.b + 18} textAnchor="middle">{p.fmtX(x)}</text>)}
        <g clipPath={`url(#${clip})`}>
          {p.bands?.map((b) => (
            <path key={b.name} className={`area f-${b.tone}`} d={`${path(b.points.map(([x, , hi]) => [x, hi]))}${path([...b.points].reverse().map(([x, lo]) => [x, lo])).replace('M', 'L')}Z`} />
          ))}
          {inView.filter((s) => !s.scatter).map((s) => <path key={s.name} className={`line s-${s.tone}${s.dashed ? ' dashed' : ''}${s.faint ? ' faint' : ''}`} d={path(s.points)} />)}
        </g>
        {p.refs?.map((r) => (
          <g key={r.label}><line className="ref" x1={m.l} x2={w - m.r} y1={sy(r.y)} y2={sy(r.y)} /><text className="ref-label" x={m.l + 6} y={sy(r.y) - 6}>{r.label}</text></g>
        ))}
        {p.marks?.map((k) => {
          const x = sx(k.x)
          return <g key={k.label + k.x}><line className="mark" x1={x} x2={x} y1={m.t - 6} y2={h - m.b} /><text className="ref-label" x={x} y={m.t - 11} textAnchor={k.side ?? (x > w - 70 ? 'end' : x < 90 ? 'start' : 'middle')}>{k.label}</text></g>
        })}
        {inView.filter((s) => s.dots).map((s) => s.points.map(([x, y], i) => (
          <g key={s.name + i}><circle className={`dot f-${s.tone}`} cx={sx(x)} cy={sy(y)} r="5" />{s.labels?.[i] && <text className="dot-label" x={sx(x) + 9} y={sy(y) - 7}>{s.labels[i]}</text>}</g>
        )))}
        {readout.length > 0 && at !== null && (
          <g><line className="cross" x1={sx(at)} x2={sx(at)} y1={m.t} y2={h - m.b} />{readout.map(({ s, pt }) => <circle key={s.name} className={`dot f-${s.tone}`} cx={sx(pt[0])} cy={sy(pt[1])} r="4.500" />)}</g>
        )}
      </svg>
      {readout.length > 0 && at !== null && (
        <div className="tip" style={{ left: Math.min(Math.max(sx(at), 80), w - 80), top: m.t }} role="status">
          <span>{(p.fmtTip ?? p.fmtX)(at)}</span>
          {readout.map(({ s, pt }) => <b key={s.name}><i className={`key line t-${s.tone}`} />{p.fmtY(pt[1])} <em>{s.name}</em></b>)}
        </div>
      )}
      {p.xLabel && <p className="axis">{p.xLabel}</p>}
      {!p.series.some((s) => s.points.length) && <p className="empty">{p.empty ?? 'No readings in this range.'}</p>}
    </div>
  )
}

/** Title states the finding, the note says how to read it, and every figure can turn into a table. */
export function Figure(p: { title: string; note?: ReactNode; head?: string[]; rows?: () => (string | number)[][]; children: ReactNode; wide?: boolean }) {
  const [table, setTable] = useState(false)
  return (
    <figure className={p.wide ? 'fig wide' : 'fig'}>
      <figcaption>
        <h3>{p.title}</h3>
        {p.rows && <button className="quiet" onClick={() => setTable(!table)} aria-pressed={table}>{table ? 'Chart' : 'Table'}</button>}
        {p.note && <p>{p.note}</p>}
      </figcaption>
      {table && p.rows ? <Table head={p.head!} rows={p.rows()} /> : p.children}
    </figure>
  )
}

export const Table = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => (
  <div className="scroll">
    <table>
      <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => (j ? <td key={j}>{c}</td> : <th key={j} scope="row">{c}</th>))}</tr>)}</tbody>
    </table>
  </div>
)
