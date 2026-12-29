import { useState } from 'react'
import { simView, useStore } from '../data/store'
import { DEFAULT_POLICY, orderInDays, shouldOrder, waitDays } from '../engine/forecast'
import { FEATURES, PROJECT, STACK } from '../project'
import { Figure, Table } from '../ui/Chart'
import { CylinderRecord, redZone, RemainingChart, Slider, Status } from '../ui/bits'
import { date, days, kg } from '../ui/format'
import { Record } from '../ui/Record'
import { Architecture, RigDrawing } from '../ui/Rig'
import { Scope } from '../ui/Scope'
import { DAY_S } from '../engine/usage'

const HERO = { cap: 12.5, rate: 0.62, uses: [0.5, 0.7, 0.42, 0.95, 1.1, 0.55, 0.4, 0.62, 0.5, 0.8, 1.05, 0.6, 0.48, 0.66, 0.7, 0.4, 0.9, 1.0, 0.5, 0.6] }

export function HeroRecord() {
  const [gas, setGas] = useState(6.8)
  const zone = 0.2 + HERO.rate * DEFAULT_POLICY.cover * waitDays(DEFAULT_POLICY)
  const left = Math.max(0, gas - 0.2) / HERO.rate
  return (
    <div className="hero-record">
      <Record remainingKg={gas} capacityKg={HERO.cap} cycleDaily={HERO.uses} ratePerDay={HERO.rate} redZoneKg={zone} title="Drag the needle" big={kg(gas)} small={gas <= 0.2 ? 'empty' : `${days(left)} left`} onScrub={setGas} />
      <p aria-live="polite">{gas <= 0.2 ? 'That’s the run-out groove. Dinner is late.' : gas <= zone ? 'In the red. A delivery ordered now might not make it.' : 'Each groove is a day of cooking. Red is where ordering becomes too late.'}</p>
    </div>
  )
}

/** Lift three cylinders, guess what's inside, find out how good your arms are. */
export function GuessGame() {
  const [rounds, setRounds] = useState(() => shuffle())
  const [i, setI] = useState(0)
  const [guess, setGuess] = useState(50)
  const [lift, setLift] = useState(0)
  const [shown, setShown] = useState(false)
  const [errors, setErrors] = useState<number[]>([])
  const truth = rounds[i]
  const done = errors.length === rounds.length
  const avg = errors.length ? Math.round(errors.reduce((a, b) => a + b, 0) / errors.length) : 0
  const reveal = () => { setShown(true); setErrors([...errors, Math.abs(guess - truth)]) }
  const next = () => {
    if (done) { setRounds(shuffle()); setI(0); setErrors([]) } else setI(i + 1)
    setShown(false); setGuess(50); setLift(0)
  }
  return (
    <div className="guess">
      <div className="lift" key={`${i}-${lift}`} data-lift={lift > 0} style={{ '--h': `${46 - truth * 0.32}px`, '--d': `${0.7 + truth * 0.008}s` } as React.CSSProperties}>
        <svg viewBox="80 10 164 206" aria-hidden="true">
          <clipPath id="cyl"><path d="M96 92q0-34 34-40h64q34 6 34 40v96q0 22-20 22h-92q-20 0-20-22z" /></clipPath>
          <path className="c-body" d="M96 92q0-34 34-40h64q34 6 34 40v96q0 22-20 22h-92q-20 0-20-22z" />
          {shown && <rect className="c-gas" clipPath="url(#cyl)" x="90" width="150" y={210 - truth * 1.58} height={truth * 1.58} />}
          <path className="c-collar" d="M130 52V26q0-8 8-8h48q8 0 8 8v26h-12V34h-40v18z" /><rect className="c-valve" x="154" y="30" width="16" height="22" />
        </svg>
      </div>
      <div>
        <p className="muted">Cylinder {i + 1} of {rounds.length}</p>
        <button onClick={() => setLift(lift + 1)}>Lift it</button>
        <Slider id="guess" label="Your guess" value={guess} min={0} max={100} step={1} show={(v) => `${v}% full`} onChange={(v) => !shown && setGuess(v)} />
        {shown ? <p className="result"><b>It was {truth}% full.</b> You were {Math.abs(guess - truth)} points off.{done && ` Average miss: ${avg} points, about ${days((avg / 100) * HERO.cap / HERO.rate)} of cooking.`}</p> : <p className="muted">Lighter cylinders come up higher. That’s all you get, same as real life.</p>}
        {shown ? <button className="primary" onClick={next}>{done ? 'Play again' : 'Next cylinder'}</button> : <button className="primary" onClick={reveal}>Check</button>}
      </div>
    </div>
  )
}
const shuffle = () => [0, 1, 2].map((k) => Math.round(8 + k * 30 + Math.random() * 24)).sort(() => Math.random() - 0.5)

const KITCHENS = [
  { name: 'A family home', cap: 12.5, rate: 0.42 },
  { name: 'A chop bar', cap: 14.5, rate: 1.95 },
]
export function SameTwenty() {
  const [lead, setLead] = useState(48)
  return (
    <div>
      <Slider id="lead-story" label="The depot takes" value={lead} min={6} max={120} step={6} show={(v) => (v < 24 ? `${v} hours` : `${+(v / 24).toFixed(1)} days`)} onChange={setLead} />
      <div className="race">
        {KITCHENS.map((k) => {
          const lasts = (k.cap * 0.2 - 0.2) / k.rate
          const ok = lasts * 24 >= lead
          return (
            <div key={k.name}>
              <h3>{k.name}</h3>
              <p className="muted">Uses about {k.rate} kg a day. The alert fires at 20%.</p>
              <div className="racebar"><i className="gas" style={{ width: `${(lasts / 6) * 100}%` }} /><i className="truck" style={{ left: `${(lead / 24 / 6) * 100}%` }} /></div>
              <p>Gas lasts <b>{days(lasts)}</b>. {ok ? <Status tone="good">Delivery makes it</Status> : <Status tone="bad">Runs out first</Status>}</p>
            </div>
          )
        })}
      </div>
      <p className="muted">Blue is the gas left when the alert fires. The red line is when the delivery arrives.</p>
    </div>
  )
}

const STEPS = ['Weigh', 'Filter', 'Subtract', 'Learn', 'Forecast', 'Order'] as const

export function HowItWorks() {
  useStore((s) => s.now)
  const [step, setStep] = useState(0)
  const v = simView('sim-02')
  const c = v.customer
  const gross = v.remainingKg + c.tareKg
  const max = Math.max(...v.daily.slice(-14).map((d) => d.kg), 0.1)
  return (
    <div className="how">
      <div className="steps" role="group" aria-label="Steps">{STEPS.map((s, i) => <button key={s} aria-pressed={i === step} onClick={() => setStep(i)}><b>{i + 1}</b>{s}</button>)}</div>
      <div className="stepbody">
        {step === 0 && <><div><h3>A board that weighs the cylinder</h3><p>One load cell bends very slightly under the weight. The HX711 turns that bend into a number and the ESP32 reads it ten times a second. Nothing touches the gas.</p></div><RigDrawing /></>}
        {step === 1 && <><div><h3>Ignore everything that isn’t gas</h3><p>Cheap sensors jitter, and kitchens are rough. A median throws out knocks, a moving average smooths the rest, and a jump of more than half a kilo is flagged, because no burner works that fast. Try to fool it.</p></div><Scope /></>}
        {step === 2 && <><div><h3>Take away the empty cylinder</h3><p>Every cylinder has its empty weight stamped on the collar, marked TW. Subtract it and what’s left is gas.</p></div>
          <div className="subtract"><div className="stack" role="img" aria-label={`${kg(gross)} on the scale is ${kg(c.tareKg)} of steel and ${kg(v.remainingKg)} of gas`}><i className="steel" style={{ flexGrow: c.tareKg }}>Steel</i><i className="gas" style={{ flexGrow: Math.max(v.remainingKg, 0.01) }}>{v.remainingKg > 2 && 'Gas'}</i></div><p className="sum">{kg(gross)} on the scale, minus {kg(c.tareKg)} of steel, leaves <b>{kg(v.remainingKg)} of gas</b></p></div></>}
        {step === 3 && <><div><h3>Learn this kitchen, not the average one</h3><p>Each day’s use is measured and remembered. Weekends, parties and quiet days all count, and so does how much they vary.</p></div>
          <Figure title={`${c.name}, last ${Math.min(14, v.daily.length)} days`} head={['Day', 'Gas used']} rows={() => v.daily.slice(-14).map((d) => [date(d.day), kg(d.kg, 2)])}>
            <div className="cols" role="img" aria-label="Gas used per day">{v.daily.slice(-14).map((d) => <div key={d.day} title={`${date(d.day)}: ${kg(d.kg, 2)}`}><i style={{ height: `${(d.kg / max) * 100}%` }} /><span>{date(d.day)[0]}</span></div>)}</div>
          </Figure></>}
        {step === 4 && <><div><h3>A range, not a promise</h3><p>The engine plays out 1,000 possible futures from this kitchen’s own habits. The middle one is the best guess, and the spread shows how sure it is.</p>{v.f && <p>Right now: <b>{days(v.f.p50)}</b>, likely between {days(v.f.p10)} and {days(v.f.p90)}.</p>}</div><RemainingChart v={v} policy={DEFAULT_POLICY} from={v.now - 14 * DAY_S} height={260} /></>}
        {step === 5 && <><div><h3>Order while there’s still time</h3><p>Two questions decide it. Is there more than a 5% chance of running out before a delivery could arrive? And if this kitchen suddenly cooked twice as much, would the gas still last the wait? If either answer is bad, it orders.</p>
          {v.f && <p>With a two-day delivery: <b>{shouldOrder(v.f, DEFAULT_POLICY) ? 'order now' : `order by ${date(v.now + orderInDays(v.f, DEFAULT_POLICY) * DAY_S)}`}</b>. That’s {kg(redZone(v.f, DEFAULT_POLICY))} still in the cylinder.</p>}</div><CylinderRecord v={v} policy={DEFAULT_POLICY} /></>}
      </div>
    </div>
  )
}

export const StatusTable = () => (
  <div className="statustable"><Table head={['Feature', 'What it does', 'In simulation', 'On the real rig']} rows={FEATURES.map((f) => [
    <>{f.name}{f.mvp && <em className="tag">MVP</em>}</>, f.what,
    f.sim ? <Status tone="good">Working</Status> : <Status tone="none">Not yet</Status>,
    f.rig === 'working' ? <Status tone="good">Working</Status> : f.rig === 'started' ? <Status tone="warn">Started</Status> : <Status tone="none">Next</Status>,
  ])} /></div>
)

export default function Story() {
  const evaluation = useStore((s) => s.evaluation)
  const o = evaluation?.overall
  return (
    <>
      <section className="band field hero">
        <div>
          <h1>Know the day your gas runs out.</h1>
          <p className="lead">A scale under the cylinder, a forecast that learns your kitchen, and an order that goes out early enough to arrive.</p>
          <div className="row"><a className="button primary" href="#/monitor">Open the monitor</a><a className="button" href="#/present">Present it</a></div>
          <p className="credit">{PROJECT.title}. Final year project by {PROJECT.author}{PROJECT.institution && `, ${PROJECT.institution}`}{PROJECT.supervisor && `. Supervised by ${PROJECT.supervisor}`}.</p>
        </div>
        <HeroRecord />
      </section>

      <section className="band split">
        <div><h2>First, try it the old way</h2><p>In Ghana, most people find out the gas is finished when the fire goes out halfway through cooking. Before that, the usual test is to lift the cylinder and guess. Go on.</p></div>
        <GuessGame />
      </section>

      <section className="band tint split">
        <div><h2>A 20% alert isn’t enough</h2><p>Plenty of gadgets already weigh the cylinder and beep at a fixed level. But 20% is most of a week in one kitchen and barely a day in another, and the depot takes as long as it takes.</p></div>
        <SameTwenty />
      </section>

      <section className="band"><h2>How it works</h2><HowItWorks /></section>

      <section className="band blue">
        <h2>Does it work?</h2>
        {o ? <>
          <dl className="bigs">
            <div><dt>{o.smart.ranOut} of {o.smart.runs}</dt><dd>simulated cylinders ran out waiting for a delivery, using the forecast</dd></div>
            <div><dt>{o.fixed.ranOut} of {o.fixed.runs}</dt><dd>ran out using a fixed {evaluation.options.thresholdPct}% alert</dd></div>
            <div><dt>{Math.round(o.coverage * 100)}%</dt><dd>of true run-out times fell inside the forecast range. The target is 80%.</dd></div>
          </dl>
          <p>All simulated so far. The real rig gets its own evidence as it’s built. <a href="#/evaluation">See the full evaluation</a></p>
        </> : <p>Running the evaluation in your browser. This takes a few seconds.</p>}
      </section>

      <section className="band"><h2>Where the project stands</h2><StatusTable /></section>

      <section className="band split">
        <div><h2>What it’s built with</h2><dl className="stackl">{STACK.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>
        <div><Architecture /><h3>Safety</h3><p>The scale sits outside the gas system and only ever weighs the cylinder. Testing uses empty or dummy cylinders, and the design will be reviewed before any trial with a full one.</p><p><a href={PROJECT.repo}>Read the code on GitHub</a></p></div>
      </section>
    </>
  )
}
