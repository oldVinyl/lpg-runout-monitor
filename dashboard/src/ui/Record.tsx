/**
 * The cylinder as a record. Distance from the label is gas remaining, so:
 *   - every groove is one day of cooking, and heavy days are wider,
 *   - the needle is now,
 *   - unplayed grooves are the days left,
 *   - the red grooves are the run-out zone: put the needle there and a delivery would be too late.
 */
import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { clamp } from '../engine/stats'

const OUTER = 100
const LABEL = 36
const PIVOT = { x: 104, y: -96 }
const ARM = 128

interface Props {
  remainingKg: number
  capacityKg: number
  cycleDaily?: number[] // kg used on each complete day, oldest first
  cycleStartKg?: number
  ratePerDay: number | null
  redZoneKg: number // order before the level falls to here
  spinning?: boolean
  title: string
  big: string
  small?: string
  onScrub?: (kg: number) => void
}

export const radiusFor = (kg: number, cap: number) => LABEL + (OUTER - LABEL) * clamp(kg / cap, 0, 1)

/** Where an arm of fixed length, pivoting at the corner, touches a groove of radius r. */
function needleAt(r: number) {
  const d = Math.hypot(PIVOT.x, PIVOT.y)
  const along = (r * r - ARM * ARM + d * d) / (2 * d)
  const off = Math.sqrt(Math.max(0, r * r - along * along))
  const ux = PIVOT.x / d
  const uy = PIVOT.y / d
  return { x: along * ux - off * uy, y: along * uy + off * ux }
}

export function Record(p: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const { capacityKg: cap, remainingKg } = p
  const r = (kg: number) => radiusFor(kg, cap)

  const played: number[] = [] // groove boundaries in kg, outside in
  let level = p.cycleStartKg ?? cap
  played.push(level)
  for (const use of p.cycleDaily ?? []) {
    level -= use
    if (level > remainingKg) played.push(level)
  }
  played.push(remainingKg)

  const ahead: number[] = [remainingKg]
  if (p.ratePerDay && p.ratePerDay > cap / 90) {
    for (let kg = remainingKg - p.ratePerDay; kg > 0.05; kg -= p.ratePerDay) ahead.push(kg)
  }
  const red = r(Math.min(p.redZoneKg, cap))
  const now = r(remainingKg)
  const n = needleAt(now)

  const move = (e: PointerEvent) => {
    if (!p.onScrub || !(e.buttons & 1)) return
    const m = svg.current!.getScreenCTM()!.inverse()
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m)
    p.onScrub((clamp((Math.hypot(pt.x, pt.y) - LABEL) / (OUTER - LABEL), 0, 1)) * cap)
  }
  const key = (e: KeyboardEvent) => {
    const step = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02, PageUp: 0.1, PageDown: -0.1, Home: -1, End: 1 }[e.key]
    if (step === undefined || !p.onScrub) return
    e.preventDefault()
    p.onScrub(clamp(remainingKg + step * cap, 0, cap))
  }
  const interactive = p.onScrub
    ? {
        role: 'slider', tabIndex: 0, 'aria-label': `${p.title}: gas remaining`, 'aria-valuemin': 0, 'aria-valuemax': cap,
        'aria-valuenow': Number(remainingKg.toFixed(1)), 'aria-valuetext': `${remainingKg.toFixed(1)} kg`,
        onKeyDown: key, onPointerMove: move,
        onPointerDown: (e: PointerEvent) => { (e.target as Element).setPointerCapture?.(e.pointerId); move(e) },
      }
    : { role: 'img', 'aria-label': `${p.title}: ${remainingKg.toFixed(1)} of ${cap} kg remaining` }

  return (
    <svg ref={svg} className={`record${p.onScrub ? ' scrub' : ''}`} viewBox="-104 -112 226 218" {...interactive}>
      <circle className="rec-shadow" cx="3" cy="4" r={OUTER} />
      <g className={p.spinning ? 'spin' : 'spin paused'}>
        <circle className="rec-disc" r={OUTER} />
        {played.slice(0, -1).map((from, i) => {
          const w = r(from) - r(played[i + 1])
          return w > 0.05 && <circle key={i} className={i % 2 ? 'rec-played alt' : 'rec-played'} r={(r(from) + r(played[i + 1])) / 2} strokeWidth={w} />
        })}
        <circle className="rec-ahead" r={(now + LABEL) / 2} strokeWidth={Math.max(0, now - LABEL)} />
        {red > LABEL + 0.3 && <circle className={remainingKg <= p.redZoneKg ? 'rec-red hot' : 'rec-red'} r={(Math.min(red, now) + LABEL) / 2} strokeWidth={Math.max(0, Math.min(red, now) - LABEL)} />}
        {ahead.slice(1).map((kg, i) => <circle key={i} className="rec-groove" r={r(kg)} />)}
        {/* a pressing mark, so you can see it turn */}
        <path className="rec-mark" d={`M0 ${-OUTER + 1.5}V${-OUTER + 7}`} />
      </g>
      <path className="rec-sheen" d="M0 0L-86 -46A97.5 97.5 0 0 1 -52 -82.500Z" />
      <path className="rec-sheen" d="M0 0L86 46A97.5 97.5 0 0 1 52 82.500Z" />
      <circle className="rec-label" r={LABEL} />
      <text className="rec-title" y="-15">{p.title.length > 20 ? `${p.title.slice(0, 19)}…` : p.title}</text>
      <text className="rec-big" y="5">{p.big}</text>
      {p.small && <text className="rec-small" y="25">{p.small}</text>}
      <circle className="rec-hole" cy="14.500" r="2.200" />
      <g className="arm">
        <circle className="arm-base" cx={PIVOT.x} cy={PIVOT.y} r="11" />
        <path className="arm-tube" d={`M${PIVOT.x} ${PIVOT.y}L${n.x} ${n.y}`} />
        <circle className="arm-cap" cx={PIVOT.x} cy={PIVOT.y} r="5" />
        <g transform={`translate(${n.x} ${n.y}) rotate(${(Math.atan2(PIVOT.y - n.y, PIVOT.x - n.x) * 180) / Math.PI})`}>
          <rect className="arm-head" x="-3" y="-4" width="17" height="8" rx="1.500" />
          <circle className="arm-tip" r="2" />
        </g>
      </g>
    </svg>
  )
}
