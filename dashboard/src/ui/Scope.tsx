/** A live 10 Hz load-cell trace running through the real filter code. */
import { useEffect, useRef, useState } from 'react'
import { makeRng } from '../engine/rng'
import { FILTER, SignalFilter, SignalSource, type Disturbance, type FilterOutput } from '../engine/signal'
import { Chart } from './Chart'
import { Status } from './bits'
import { kg } from './format'

const SECONDS = 20

export function usePracticeRig(startKg = 20, noiseKg = 0.015) {
  const rig = useRef<{ src: SignalSource; filter: SignalFilter } | null>(null)
  rig.current ??= { src: new SignalSource(makeRng(Date.now() & 0xffff), startKg, noiseKg), filter: new SignalFilter() }
  const [log, setLog] = useState<FilterOutput[]>(() => Array.from({ length: SECONDS * 10 }, () => rig.current!.filter.push(rig.current!.src.next())))
  const all = useRef<FilterOutput[]>([])
  useEffect(() => {
    const id = setInterval(() => {
      if (document.hidden) return
      const { src, filter } = rig.current!
      const next = [filter.push(src.next()), filter.push(src.next())]
      all.current.push(...next)
      if (all.current.length > 9000) all.current.splice(0, 1000)
      setLog((l) => [...l.slice(next.length), ...next])
    }, 200)
    return () => clearInterval(id)
  }, [])
  return { log, all, src: rig.current.src, disturb: (k: Disturbance) => rig.current!.src.disturb(k) }
}

/** Practice readings come at a steady 10 Hz. Live ones carry their own time in `ts`. */
export function ScopeChart({ log }: { log: { raw: number; filtered: number; ts?: number }[] }) {
  const lo = Math.min(...log.map((o) => Math.min(o.raw, o.filtered)))
  const hi = Math.max(...log.map((o) => Math.max(o.raw, o.filtered)))
  const pad = Math.max(0.06, (hi - lo) * 0.12)
  const n = log.length
  const end = log[n - 1].ts
  const x = (i: number) => (end === undefined ? (i - n + 1) / FILTER.hz : log[i].ts! - end)
  const span = -x(0)
  const step = [2.5, 5, 10, 30, 60, 120, 300].find((s) => span / s <= 9) ?? 600
  const xTicks = Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => -i * step || 0)
  return (
    <Chart height={240} xTicks={xTicks} x={[x(0), 0]} y={[lo - pad, hi + pad]} fmtX={(s) => (s === 0 ? 'now' : step >= 60 ? `${+(s / 60).toFixed(1)} min` : `${s} s`)} fmtY={(y) => y.toFixed(hi - lo > 1 ? 1 : 2)}
      series={[{ name: 'Raw', points: log.map((o, i) => [x(i), o.raw]), tone: 'grey' }, { name: 'Filtered', points: log.map((o, i) => [x(i), o.filtered]), tone: 'blue' }]}
      summary="Raw and filtered weight over the last few seconds" />
  )
}

export function Scope() {
  const { log, disturb } = usePracticeRig()
  const last = log[log.length - 1]
  return (
    <div className="scope">
      <div className="row">
        <button onClick={() => disturb('lean')}>Lean on it</button>
        <button onClick={() => disturb('tap')}>Knock it</button>
        <button onClick={() => disturb('burn')}>Burn 50 g</button>
        <span className="push">{last.event ? <Status tone="warn">Disturbed, ignoring</Status> : last.stable ? <Status tone="good">Stable, {kg(last.filtered, 2)}</Status> : <Status tone="none">Settling</Status>}</span>
      </div>
      <ScopeChart log={log} />
    </div>
  )
}
