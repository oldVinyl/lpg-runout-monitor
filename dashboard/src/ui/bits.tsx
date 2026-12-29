import { useEffect, useRef, useState, type ReactNode } from 'react'
import { waitDays, type Forecast, type Policy } from '../engine/forecast'
import { DAY_S, EMPTY_KG } from '../engine/usage'
import { quantile } from '../engine/stats'
import { orderDue, type CylinderView } from '../data/view'
import { Chart, timeTicks } from './Chart'
import { date, dateTime, days, kg, shortDate, time } from './format'
import { Record } from './Record'

export const Slider = (p: { id: string; label: string; value: number; min: number; max: number; step: number; show: (v: number) => string; onChange: (v: number) => void }) => (
  <label className="slider" htmlFor={p.id}>
    <span>{p.label}<b>{p.show(p.value)}</b></span>
    <input id={p.id} type="range" min={p.min} max={p.max} step={p.step} value={p.value} aria-valuetext={p.show(p.value)} onChange={(e) => p.onChange(Number(e.target.value))} />
  </label>
)

export function Choice<T extends string | number>(p: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="choice" role="group" aria-label={p.label}>
      {p.options.map(([v, name]) => <button key={v} aria-pressed={v === p.value} onClick={() => p.onChange(v)}>{name}</button>)}
    </div>
  )
}

export type Tone = 'good' | 'warn' | 'bad' | 'none'
const ICON: { [k in Tone]: string } = { good: 'M4 9l3.500 3.500L14 5.500', warn: 'M9 4v6M9 13.200v.1', bad: 'M5 5l8 8M13 5l-8 8', none: 'M5 9h8' }
export const Status = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span className={`status ${tone}`}><svg viewBox="0 0 18 18" aria-hidden="true"><path d={ICON[tone]} /></svg>{children}</span>
)

/** Gas needed to outlast a delivery, by both ordering checks. The needle crosses it exactly when the rule fires. */
export function redZone(f: Forecast | null, policy: Policy): number {
  if (!f || !f.p50) return 0
  const usable = Math.max(0, f.remainingKg - EMPTY_KG)
  const wait = waitDays(policy)
  const riskDays = quantile(f.days, policy.alpha)
  const byRisk = riskDays > 0 ? usable * (wait / riskDays) : usable
  return Math.max(byRisk, policy.cover * wait * f.ratePerDay) + EMPTY_KG
}

export function verdict(v: CylinderView, policy: Policy): { tone: Tone; title: string; detail: string } {
  const { f } = v
  if (v.index < 0) return { tone: 'none', title: 'No readings yet', detail: 'Waiting for the first message from the scale.' }
  if (v.remainingKg <= EMPTY_KG) return { tone: 'bad', title: 'Out of gas', detail: 'Order a refill now. The forecast starts again with the next cylinder.' }
  const inDays = orderDue(v, policy)
  if (!f && inDays === 0) return { tone: 'bad', title: 'Order now', detail: 'It’s too soon for a forecast, but there’s less than a fifth left.' }
  if (!f || inDays === null) return { tone: 'none', title: 'Still learning', detail: 'The forecast needs at least one full day of cooking.' }
  const by = v.now + inDays * DAY_S
  if (inDays <= 0) return { tone: 'bad', title: 'Order now', detail: `Wait any longer, and one busy spell could finish the gas before a ${policy.leadHours}-hour delivery arrives.` }
  if (inDays < 2) return { tone: 'warn', title: `Order by ${dateTime(by)}`, detail: `That leaves room for a ${policy.leadHours}-hour delivery.` }
  return { tone: 'good', title: `No rush. Order by ${date(by)}`, detail: `That leaves room for a ${policy.leadHours}-hour delivery.` }
}

export function CylinderRecord({ v, policy }: { v: CylinderView; policy: Policy }) {
  return (
    <Record
      remainingKg={v.remainingKg} capacityKg={v.customer.capacityKg} cycleDaily={v.cycleDaily} cycleStartKg={v.cycleStartKg}
      ratePerDay={v.f?.ratePerDay ?? null} redZoneKg={redZone(v.f, policy)} spinning={v.burning}
      title={v.customer.name} big={kg(v.remainingKg)} small={`of ${v.customer.capacityKg} kg`}
    />
  )
}

/** Gas remaining so far, then the forecast fanning out to empty. */
export function RemainingChart({ v, policy, from, height }: { v: CylinderView; policy: Policy; from: number; height?: number }) {
  const { a, index, f, customer, now } = v
  const pts: [number, number][] = []
  const first = a.t.findIndex((t) => t >= from)
  if (first >= 0) {
    const step = Math.max(1, Math.floor((index - first) / 600))
    for (let i = first; i <= index; i += step) pts.push([a.t[i], a.remaining[i]])
    if (index >= first) pts.push([a.t[index], a.remaining[index]])
  }
  const end = f ? now + Math.min(f.p90, 60) * DAY_S * 1.06 : now + 3600
  const x: [number, number] = [Math.max(from, a.t[0] ?? from), end]
  const at = (d: number) => now + d * DAY_S
  const last = v.lastAt ?? now // the fan starts at the last reading, even if the scale has gone quiet since
  const span = x[1] - x[0]
  const level = v.remainingKg
  return (
    <Chart
      height={height ?? 300} x={x} y={[0, customer.capacityKg]}
      series={[
        { name: 'Gas remaining', points: pts, tone: 'blue' },
        ...(f ? [{ name: 'Forecast', points: [[last, level], [at(f.p50), 0]] as [number, number][], tone: 'blue' as const, dashed: true, hideFromTip: true }] : []),
      ]}
      bands={f ? [{ name: 'Likely range (P10 to P90)', tone: 'blue', points: [[last, level, level], [at(f.p10), 0, level * (1 - (at(f.p10) - last) / Math.max(1, at(f.p90) - last))], [at(f.p90), 0, 0]] }] : []}
      refs={f ? [{ y: redZone(f, policy), label: `Order before ${kg(redZone(f, policy))}` }] : []}
      marks={[{ x: now, label: 'Now' }, ...(f && f.p50 > 0.6 ? [{ x: at(f.p50), label: shortDate(at(f.p50)) }] : [])]}
      xTicks={timeTicks(x, 7)} fmtX={span < 2 * DAY_S ? time : shortDate} fmtTip={dateTime} fmtY={(y) => `${+y.toFixed(1)}`} yLabel="kg"
      summary={`Gas remaining over time. Now ${kg(level)}.${f ? ` Forecast to run out in ${days(f.p50)}, between ${days(f.p10)} and ${days(f.p90)}.` : ''}`}
    />
  )
}

export function Dialog(p: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (p.open && !d.open) d.showModal()
    if (!p.open && d.open) d.close()
  }, [p.open])
  return (
    <dialog ref={ref} onClose={p.onClose} onClick={(e) => e.target === ref.current && p.onClose()} aria-label={p.title}>
      <div className="dialog"><header><h2>{p.title}</h2><button className="quiet" onClick={p.onClose}>Close</button></header>{p.open && p.children}</div>
    </dialog>
  )
}

export function FileButton(p: { id: string; children: ReactNode; onText: (name: string, text: string) => void }) {
  return (
    <label className="button" htmlFor={p.id}>{p.children}
      <input id={p.id} type="file" accept=".csv,.txt,text/csv" onChange={async (e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (f) p.onText(f.name, await f.text())
      }} />
    </label>
  )
}

/** For values that need a second click before they do something to real hardware or saved data. */
export function ConfirmButton({ children, sure, onConfirm, disabled }: { children: ReactNode; sure: string; onConfirm: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])
  return <button className={armed ? 'danger' : ''} disabled={disabled} onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}>{armed ? sure : children}</button>
}
