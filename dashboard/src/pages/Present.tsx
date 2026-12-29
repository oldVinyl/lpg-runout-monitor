import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { simView, useStore } from '../data/store'
import { assessCalibration } from '../engine/calibration'
import type { EvalResult } from '../engine/evaluate'
import { DAY_S } from '../engine/usage'
import { PROJECT } from '../project'
import { Table } from '../ui/Chart'
import { CylinderRecord, RemainingChart, Status, verdict } from '../ui/bits'
import { date, days, grams, kg, pct } from '../ui/format'
import { Futures } from '../ui/Futures'
import { Architecture, RigDrawing } from '../ui/Rig'
import { Scope } from '../ui/Scope'
import { Reliability, Tradeoff } from './Evaluation'
import { GuessGame, HeroRecord, SameTwenty, StatusTable } from './Story'

/** Chart height that leaves room for the title and the bar on any projector. */
const room = () => Math.min(560, Math.max(260, innerHeight - 485))

interface Slide { title: string; field?: boolean; sim?: boolean; notes: string; body: () => ReactNode }

const NeedsEval = ({ children }: { children: (r: EvalResult) => ReactNode }) => {
  const r = useStore((s) => s.evaluation)
  return r ? <>{children(r)}</> : <p className="lead">Running the evaluation.</p>
}
const LiveCylinder = () => {
  const s = useStore((x) => x)
  const v = simView('sim-02')
  const say = verdict(v, s.policy)
  return (
    <div className="split wideleft">
      <RemainingChart v={v} policy={s.policy} from={s.now - 14 * DAY_S} height={room()} />
      <div><CylinderRecord v={v} policy={s.policy} />{v.f && <p className="lead">{days(v.f.p50)} left, likely between {date(s.now + v.f.p10 * DAY_S)} and {date(s.now + v.f.p90 * DAY_S)}.</p>}<Status tone={say.tone}>{say.title}</Status></div>
    </div>
  )
}
/** What a fixed alert costs once it's set high enough to be as safe as the forecast. */
const SameSafety = ({ r }: { r: EvalResult }) => {
  const { smart } = r.overall
  const match = r.sweep.fixed.find((p) => p.ranOut <= smart.ranOut)
  return match ? <p>To run out that rarely, a fixed alert has to go off at {match.setting}%. Then {match.early} deliveries come over {r.options.earlyDays} days early, against {smart.early}.</p> : null
}
const CalibrationSlide = () => {
  const pts = useStore((s) => s.calibration)
  const r = assessCalibration(pts)
  if (!r) return <div className="split"><RigDrawing /><div><p className="lead">The scale must read within 50 g on at least five known masses.</p><Status tone="warn">Not measured on the real rig yet</Status><p>Record it on the Bench page, and this slide fills itself in.</p></div></div>
  return <div className="split"><div><p className="hero-num">{grams(r.maxErrorKg)}</p><p className="lead">worst error across {r.masses} known masses. The target is 50 g.</p><Status tone={r.pass ? 'good' : 'bad'}>{r.pass ? 'Passes' : 'Does not pass yet'}</Status></div><Table head={['True mass', 'Measured', 'Error']} rows={pts.slice(-12).map((p) => [kg(p.expectedKg, 2), kg(p.measuredKg, 3), grams(p.measuredKg - p.expectedKg)])} /></div>
}

export const SLIDES: Slide[] = [
  { title: 'Know the day your gas runs out.', field: true, notes: 'Introduce yourself. Drag the needle while you talk: each groove is a day of cooking, and red is where ordering is already too late. That picture is the whole project.', body: () => <div className="split"><div><p className="lead">{PROJECT.title}</p><p>{PROJECT.author}{PROJECT.institution && <><br />{PROJECT.institution}</>}{PROJECT.supervisor && <><br />Supervised by {PROJECT.supervisor}</>}</p></div><HeroRecord /></div> },
  { title: 'You find out when the fire goes out', notes: 'Say why this matters to you personally. For a household it is a ruined meal, for a chop bar it is lost sales. Then ask an examiner to lift a cylinder and guess, and press Check.', body: () => <div className="split"><div><p className="lead"><b>At home</b>, a half-cooked meal and an urgent trip to the depot.</p><p className="lead"><b>At a chop bar</b>, customers waiting and nothing to sell them.</p><p className="lead"><b>At the depot</b>, every order is an emergency, because nobody saw it coming.</p></div><GuessGame /></div> },
  { title: 'A fixed alert treats every kitchen the same', notes: 'Move the slider. At two days the family is fine and the chop bar has already run out, on the same 20% alert. This is the gap in existing products.', body: () => <SameTwenty /> },
  { title: 'From weight to a decision', notes: 'Walk left to right. The dashboard talks straight to the broker today. The Spring Boot backend is planned, so say so plainly if asked.', body: () => <Architecture /> },
  { title: 'The scale has to be right first', notes: 'Show the physical rig. Explain the platform: one load cell between two boards, nothing touching the gas system.', body: () => <CalibrationSlide /> },
  { title: 'Kitchens are noisy', sim: true, notes: 'Press Lean on it, then Knock it. Grey is what the sensor sees, blue is what we believe. The jump is flagged because no burner uses half a kilo in three seconds. This trace is simulated and runs the same filter design as the device.', body: () => <Scope /> },
  { title: 'It acts out a thousand futures', sim: true, notes: 'Press Play one a few times: each line is one pretend future, built from a usual day plus the surprise from a random real past day. Then press Play 1,000. The middle is the best guess, and the spread is the range. That is the whole algorithm.', body: () => <Futures v={simView('sim-02')} height={room()} /> },
  { title: 'Gas left, and when it ends', sim: true, notes: 'This is a simulated household. The solid line is measured, the fan is the forecast. Point out the order-before line.', body: () => <LiveCylinder /> },
  { title: 'It says how sure it is, and I checked', sim: true, notes: 'The first version was overconfident: its range held the truth about half the time instead of 80%. The evaluation caught that, and the method was fixed. This is your best answer to "how did you test it?"', body: () => <NeedsEval>{(r) => <div className="split wideleft"><Reliability r={r} height={room()} /><div><p className="hero-num">{pct(r.overall.coverage)}</p><p className="lead">of true run-outs inside the forecast range. The target is 80%.</p><p>{Math.round(r.overall.maeHours)} hours average miss overall, {Math.round(r.byHorizon[0].maeHours)} in the last two days. Simulated kitchens.</p></div></div>}</NeedsEval> },
  { title: 'Rarely empty, rarely early', sim: true, notes: 'Bottom left is best. A fixed alert can avoid run-outs too, but only by delivering far too early, because it has to suit the hungriest kitchen. Mention that all of this is simulated, and that no rule reaches zero.', body: () => <NeedsEval>{(r) => <div className="split wideleft"><Tradeoff r={r} height={room()} /><div><p className="hero-num">{r.overall.smart.ranOut}<small> vs {r.overall.fixed.ranOut}</small></p><p className="lead">of {r.overall.smart.runs} simulated cylinders ran out: forecast against a fixed {r.options.thresholdPct}% alert.</p><SameSafety r={r} /></div></div>}</NeedsEval> },
  { title: 'Where it stands, and what’s next', notes: 'Be direct about what runs in simulation and what runs on the hardware. Next: the backend, a real pilot, then SMS.', body: () => <StatusTable /> },
  { title: 'Thank you. Questions?', field: true, notes: 'Likely questions. Why not just use a higher threshold? See the trade-off slide. What about power cuts? The Bench page shows it. Is it safe? It only weighs the cylinder from outside.', body: () => <div className="split"><p className="lead">{PROJECT.repo.replace('https://', '')}</p><HeroRecord /></div> },
]

const channel = () => (typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('runout-present'))

export default function Present({ notesOnly }: { notesOnly: boolean }) {
  const [i, setI] = useState(0)
  const [notes, setNotes] = useState(false)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [, beat] = useState(0)
  const ch = useRef<BroadcastChannel | null>(null)
  const go = useCallback((n: number, tell = true) => {
    const next = Math.min(SLIDES.length - 1, Math.max(0, n))
    setI(next)
    setStartedAt((t) => t ?? (next > 0 ? Date.now() : null))
    if (tell) ch.current?.postMessage({ slide: next })
  }, [])
  useEffect(() => {
    const c = (ch.current = channel())
    if (c) c.onmessage = (e: MessageEvent<{ slide?: number; hello?: true }>) => {
      if (typeof e.data.slide === 'number') go(e.data.slide, false)
      else if (e.data.hello) setI((x) => (c.postMessage({ slide: x }), x))
    }
    c?.postMessage({ hello: true })
    return () => c?.close()
  }, [go])
  useEffect(() => { const t = setInterval(() => beat((x) => x + 1), 1000); return () => clearInterval(t) }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.matches?.('input, select, textarea, [role=slider], .chart svg') || e.ctrlKey || e.metaKey || e.altKey) return
      if (['ArrowRight', 'PageDown'].includes(e.key) || (e.key === ' ' && el.tagName !== 'BUTTON')) go(i + 1)
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) go(i - 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(SLIDES.length - 1)
      else if (e.key.toLowerCase() === 'n') setNotes((n) => !n)
      else if (e.key.toLowerCase() === 'f') toggleFull()
      else if (e.key === 'Escape' && !document.fullscreenElement) location.hash = '#/'
      else return
      e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [i, go])
  const s = SLIDES[i]
  const t = startedAt ? Math.floor((Date.now() - startedAt) / 1000) : 0
  const clock = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
  const nav = <><button aria-label="Previous slide" disabled={i === 0} onClick={() => go(i - 1)}>Back</button><button className="primary" aria-label="Next slide" disabled={i === SLIDES.length - 1} onClick={() => go(i + 1)}>Next</button></>
  if (notesOnly) return <main className="speaker"><p>Slide {i + 1} of {SLIDES.length}, {clock}</p><h1>{s.title}</h1><p className="lead">{s.notes}</p>{SLIDES[i + 1] && <p className="muted">Next: {SLIDES[i + 1].title}</p>}<div className="row">{nav}<button className="quiet" onClick={() => setStartedAt(Date.now())}>Restart timer</button></div></main>
  return (
    <main className={`deck${s.field ? ' field' : ''}`}>
      <section className="slide" key={i} aria-label={`Slide ${i + 1} of ${SLIDES.length}`}><header><h1>{s.title}</h1>{s.sim && <span className="tag">Simulated data</span>}</header><div className="slidebody">{s.body()}</div></section>
      {notes && <aside className="notes"><b>{clock}</b> {s.notes}</aside>}
      <nav className="deckbar" aria-label="Slides"><a className="button quiet" href="#/">Exit</a><span>{i + 1} / {SLIDES.length}</span><progress max={SLIDES.length - 1} value={i} aria-label="Progress" />
        <button className="quiet" aria-pressed={notes} onClick={() => setNotes(!notes)}>Notes</button><button className="quiet wide" onClick={() => open('#/present/notes', 'runout-notes', 'width=620,height=560')}>Notes window</button><button className="quiet" onClick={toggleFull}>Full screen</button>{nav}</nav>
    </main>
  )
}
const toggleFull = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())?.catch(() => {}) }
