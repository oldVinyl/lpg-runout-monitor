import { useEffect, useRef, useState } from 'react'
import { calibrationToCsv, download, localDate, parseCalibration } from '../data/csv'
import { addNoiseTest, clearBench, devices, persist, useStore } from '../data/store'
import { bufferMinutes, simulateOutage } from '../engine/buffer'
import { assessCalibration, CAL_MIN_MASSES, type CalPoint } from '../engine/calibration'
import { std } from '../engine/stats'
import { Chart, Figure, Table } from '../ui/Chart'
import { Choice, ConfirmButton, FileButton, Slider, Status } from '../ui/bits'
import { grams, kg, timeS } from '../ui/format'
import { ScopeChart, usePracticeRig } from '../ui/Scope'

/** Fresh-out-of-the-box error for the practice scale, so calibration has something to show. */
const PRACTICE_ERROR = { slope: 1.0012, offset: 0.012 }

export default function Bench() {
  const s = useStore((x) => x)
  const live = s.source === 'live'
  return (
    <>
      <section className="band tight">
        <h1 className="page">Bench</h1>
        <p className="lead">Where the scale proves itself. {live ? `Measuring ${s.device || 'the real rig'}.` : 'You’re on the practice scale. Connect the real rig to record evidence.'}</p>
        {!live && <button onClick={() => dispatchEvent(new Event('runout:source'))}>Connect the rig</button>}
      </section>
      {live ? <LiveBench /> : <PracticeBench />}
      <Outage />
    </>
  )
}

function PracticeBench() {
  const rig = usePracticeRig(0)
  const [points, setPoints] = useState<CalPoint[]>([])
  const last = rig.log[rig.log.length - 1]
  const [placed, setPlaced] = useState(0)
  const place = (m: number) => { setPlaced(m); rig.src.trueKg = m * PRACTICE_ERROR.slope + PRACTICE_ERROR.offset }
  return (
    <>
      <section className="band">
        <Figure title={`The scale reads ${kg(last.filtered, 3)}`} note="Put something on it, or bother it.">
          <div className="row"><Choice label="Mass on the scale" value={placed} options={[0, 1, 5, 10, 20].map((m) => [m, m ? `${m} kg` : 'Empty'])} onChange={place} />
            <button onClick={() => rig.disturb('lean')}>Lean on it</button><button onClick={() => rig.disturb('tap')}>Knock it</button>
            <span className="push">{last.event ? <Status tone="warn">Disturbed</Status> : last.stable ? <Status tone="good">Stable</Status> : <Status tone="none">Settling</Status>}</span></div>
          <ScopeChart log={rig.log} />
        </Figure>
      </section>
      <Calibration practice placed={placed} points={points} setPoints={setPoints} reading={last.filtered} stable={last.stable} />
      <section className="band"><NoiseTest practice batch={() => rig.all.current.splice(0).map((o) => ({ raw: o.raw, filtered: o.filtered }))} /></section>
    </>
  )
}

function LiveBench() {
  const s = useStore((x) => x)
  const d = devices.get(s.device)
  const m = d?.last
  if (!d || !m) return <section className="band empty-state"><h2>Waiting for the scale</h2><p>{s.connectionError || 'Readings appear here once the rig starts sending.'}</p></section>
  const recent = d.history.slice(-240).filter((x) => x.ts > m.ts - 600)
  return (
    <>
      <section className="band">
        {m.sim && <p><Status tone="warn">This device says it is simulated, so nothing here counts as evidence from the real rig</Status></p>}
        <Figure title={`The scale reads ${kg(m.filteredKg, 3)}`} note={`Last message ${timeS(m.ts)}.`}>
          {recent.length > 1 && <ScopeChart log={recent.map((x) => ({ ts: x.ts, raw: x.grossKg, filtered: x.filteredKg }))} />}
        </Figure>
      </section>
      {m.sim ? <SimulatedDeviceCalibration reading={m.filteredKg} stable={m.stable} /> : <Calibration points={s.calibration} setPoints={(p) => persist('calibration', p)} reading={m.filteredKg} stable={m.stable} />}
      <section className="band"><NoiseTest practice={m.sim} batch={(since) => d.history.filter((x) => x.ts > since).map((x) => ({ raw: x.grossKg, filtered: x.filteredKg }))} /></section>
    </>
  )
}
function SimulatedDeviceCalibration(p: { reading: number; stable: boolean }) {
  const [points, setPoints] = useState<CalPoint[]>([])
  return <Calibration practice points={points} setPoints={setPoints} {...p} />
}

function Calibration(p: { practice?: boolean; placed?: number; points: CalPoint[]; setPoints: (p: CalPoint[]) => void; reading: number; stable: boolean }) {
  const [mass, setMass] = useState('5')
  const [error, setError] = useState('')
  useEffect(() => { if (p.placed !== undefined) setMass(String(p.placed)) }, [p.placed])
  const r = assessCalibration(p.points)
  const m = Number(mass)
  const err = p.points.map((x) => [x.expectedKg, (x.measuredKg - x.expectedKg) * 1000] as [number, number])
  const lim = Math.max(80, ...err.map(([, e]) => Math.abs(e) * 1.2))
  return (
    <section className="band tint split">
      <div>
        <h2>Calibration check</h2>
        <p>Put a known mass on, wait for it to settle, record it. Do at least {CAL_MIN_MASSES} different masses, three times each.</p>
        <div className="form"><label htmlFor="mass">True mass, kg<input id="mass" type="number" min="0" max="50" step="0.001" value={mass} onChange={(e) => setMass(e.target.value)} /></label></div>
        <div className="row">
          <button className="primary" disabled={mass === '' || !(m >= 0 && m <= 50) || !p.stable} onClick={() => p.setPoints([...p.points, { expectedKg: m, measuredKg: p.reading }])}>Record {kg(p.reading, 3)}</button>
          <button className="quiet" disabled={!p.points.length} onClick={() => p.setPoints(p.points.slice(0, -1))}>Undo</button>
        </div>
        {!p.stable && <p className="muted">Waiting for a stable reading.</p>}
        {r && <div className={`verdict ${r.pass ? 'good' : 'warn'}`}><Status tone={r.pass ? 'good' : r.maxErrorKg > 0.05 ? 'bad' : 'warn'}>{r.pass ? 'Passes' : r.maxErrorKg > 0.05 ? 'Too far off' : `${r.masses} of ${CAL_MIN_MASSES} masses done`}</Status><p>Worst error {grams(r.maxErrorKg)}, average {grams(r.meanAbsErrorKg)}. The target is 50 g or less.</p></div>}
        <div className="row">
          {!p.practice && <FileButton id="calfile" onText={(_, t) => { try { p.setPoints(parseCalibration(t)); setError('') } catch (e) { setError((e as Error).message) } }}>Import CSV</FileButton>}
          <button disabled={!p.points.length} onClick={() => download(`${p.practice ? 'practice_' : ''}calibration_${localDate()}.csv`, calibrationToCsv(p.points))}>Export CSV</button>
          {!p.practice && <ConfirmButton disabled={!p.points.length} sure="Erase all bench records" onConfirm={clearBench}>Clear</ConfirmButton>}
        </div>
        <p role="alert">{error}</p>
      </div>
      <Figure title={p.points.length ? 'How far off each reading was' : 'Errors appear here as you record'} note={p.practice ? 'Practice only. This never counts as evidence.' : 'Zero is perfect. Between the dashed lines passes.'} head={['True mass', 'Measured', 'Error']} rows={() => p.points.map((x) => [kg(x.expectedKg, 3), kg(x.measuredKg, 3), grams(x.measuredKg - x.expectedKg)])}>
        <Chart x={[-0.5, Math.max(20, ...p.points.map((x) => x.expectedKg)) + 1]} y={[-lim, lim]} fmtX={(x) => `${x}`} fmtTip={(x) => kg(x, 2)} fmtY={(y) => `${Math.round(y)}`} xLabel="True mass, kg (error in grams)" legend={false}
          series={err.length ? [{ name: 'Error, g', points: err, tone: 'blue', dots: true, scatter: true }] : []} refs={[{ y: 50, label: '+50 g' }, { y: -50, label: '−50 g' }]} summary="Calibration error for each reference mass" />
      </Figure>
    </section>
  )
}

function NoiseTest({ practice, batch }: { practice?: boolean; batch: (sinceTs: number) => { raw: number; filtered: number }[] }) {
  const tests = useStore((s) => s.noiseTests)
  const [length, setLength] = useState(practice ? 30 : 600)
  const [left, setLeft] = useState<number | null>(null)
  const [result, setResult] = useState<{ raw: number; filtered: number; n: number } | null>(null)
  const from = useRef(0)
  const take = useRef(batch)
  take.current = batch
  const start = () => { from.current = Date.now() / 1000; take.current(from.current); setResult(null); setLeft(length) }
  useEffect(() => {
    if (left === null) return
    const t = setTimeout(() => {
      if (left > 1) return setLeft(left - 1)
      setLeft(null)
      const got = take.current(from.current)
      if (got.length < 10) return setResult({ raw: NaN, filtered: NaN, n: got.length })
      const r = { raw: std(got.map((x) => x.raw)), filtered: std(got.map((x) => x.filtered)), n: got.length }
      setResult(r)
      if (!practice) addNoiseTest({ at: new Date().toISOString(), seconds: length, samples: r.n, rawStdKg: r.raw, filteredStdKg: r.filtered })
    }, 1000)
    return () => clearTimeout(t)
  }, [left, length, practice])
  return (
    <div className="split">
      <div>
        <h2>Noise at rest</h2>
        <p>Leave a steady weight on and don’t touch it. The filtered spread should stay at 20 g or less.</p>
        <Choice label="Length" value={length} options={practice ? [[10, '10 s'], [30, '30 s']] : [[60, '1 min'], [600, '10 min']]} onChange={setLength} />
        <div className="row"><button className="primary" disabled={left !== null} onClick={start}>{left !== null ? `Recording, ${left} s left` : 'Start recording'}</button>{left !== null && <button className="quiet" onClick={() => setLeft(null)}>Cancel</button>}</div>
      </div>
      <div aria-live="polite">
        {result && (Number.isNaN(result.raw) ? <p>Only {result.n} readings arrived. Record for longer, or have the rig send more often.</p> : <><dl className="bigs small"><div><dt>{grams(result.raw, 1)}</dt><dd>raw spread</dd></div><div><dt>{grams(result.filtered, 1)}</dt><dd>filtered spread</dd></div></dl><Status tone={result.filtered <= 0.02 ? 'good' : 'bad'}>{result.filtered <= 0.02 ? 'Within 20 g' : 'Over 20 g'}</Status><p className="muted">{result.n} readings{practice ? ', practice scale' : ''}.</p></>)}
        {!practice && tests.length > 0 && <Table head={['When', 'Length', 'Raw', 'Filtered']} rows={tests.map((t) => [t.at.slice(0, 16).replace('T', ' '), `${t.seconds} s`, grams(t.rawStdKg, 1), grams(t.filteredStdKg, 1)])} />}
      </div>
    </div>
  )
}

function Outage() {
  const [kind, setKind] = useState<'network' | 'power'>('network')
  const [interval, setInterval_] = useState(60)
  const [hours, setHours] = useState(6)
  const r = simulateOutage(kind, hours * 60, interval)
  return (
    <section className="band blue split">
      <div>
        <h2>What survives an outage?</h2>
        <p>The scale keeps its last 500 readings in memory. When the network returns, it sends them all.</p>
        <Choice label="Outage" value={kind} options={[['network', 'Network down'], ['power', 'Power cut']]} onChange={setKind} />
        <Choice label="Reading every" value={interval} options={[[5, 'Every 5 s, demo'], [60, 'Every minute, normal']]} onChange={setInterval_} />
        <Slider id="outage" label="It lasts" value={hours} min={0.5} max={24} step={0.5} show={(v) => `${v} hours`} onChange={setHours} />
      </div>
      <div>
        <div className="stack" role="img" aria-label={`${r.delivered} delivered, ${r.lost} lost`}>{r.delivered > 0 && <i className="kept" style={{ flexGrow: r.delivered }}>{r.delivered / r.produced > 0.2 && 'Kept'}</i>}{r.lost > 0 && <i className="lost" style={{ flexGrow: r.lost }}>{r.lost / r.produced > 0.2 && 'Lost'}</i>}</div>
        <p className="lead">{kind === 'power' ? `The scale is off too, so ${r.lost.toLocaleString('en-GB')} readings are never taken. The gas level is still right when it comes back, because weight doesn’t need a history.` : r.lost ? `${r.delivered} of ${r.produced.toLocaleString('en-GB')} readings survive. The oldest ${r.lost.toLocaleString('en-GB')} are overwritten.` : `All ${r.produced.toLocaleString('en-GB')} readings survive.`}</p>
        <p>At this rate the buffer lasts {bufferMinutes(interval) >= 60 ? `${(bufferMinutes(interval) / 60).toFixed(1)} hours` : `${Math.floor(bufferMinutes(interval))} minutes`}. Saving to flash, so readings also survive a power cut, is planned for after the MVP.</p>
      </div>
    </section>
  )
}
