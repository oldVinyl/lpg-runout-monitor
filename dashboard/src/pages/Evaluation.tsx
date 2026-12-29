import { useState } from 'react'
import { download } from '../data/csv'
import { runEvaluation, useStore } from '../data/store'
import { assessCalibration } from '../engine/calibration'
import type { EvalResult } from '../engine/evaluate'
import { toMarkdown } from '../engine/report'
import { Chart, Figure, Table } from '../ui/Chart'
import { Choice, Slider, Status } from '../ui/bits'
import { PROJECT } from '../project'
import { grams, pct } from '../ui/format'

const h = (x: number) => (Number.isFinite(x) ? `${Math.round(x)} h` : 'n/a')

export function Reliability({ r, height }: { r: EvalResult; height?: number }) {
  return (
    <Chart height={height ?? 280} x={[0, 1]} y={[0, 1]} fmtX={pct} fmtY={pct} xLabel="How sure the forecast was that gas would be gone by then" xTicks={[0, 0.25, 0.5, 0.75, 1]}
      series={[{ name: 'Perfectly honest', points: [[0, 0], [1, 1]], tone: 'grey', dashed: true, hideFromTip: true }, { name: 'How often it really was', points: r.reliability.map((p) => [p.nominal, p.observed]), tone: 'blue', dots: true }]}
      summary={r.reliability.map((p) => `${pct(p.nominal)} predicted, ${pct(p.observed)} observed`).join('. ')} />
  )
}

export function Tradeoff({ r, height }: { r: EvalResult; height?: number }) {
  const share = (n: number, runs: number) => n / runs
  const line = (pts: EvalResult['sweep']['fixed']) => pts.map((p) => [share(p.early, p.runs), share(p.ranOut, p.runs)] as [number, number])
  const top = Math.max(...line(r.sweep.fixed).map((p) => p[1]), ...line(r.sweep.smart).map((p) => p[1]))
  const right = Math.max(...line(r.sweep.fixed).map((p) => p[0]), 0.1)
  return (
    <Chart height={height ?? 340} x={[-0.02, right * 1.1]} y={[0, Math.min(1, top * 1.1)]} fmtX={(v) => pct(Math.max(0, v))} fmtY={pct} xLabel="Delivered too early (ran out first, on the left axis)"
      series={[{ name: 'Fixed threshold', points: line(r.sweep.fixed), tone: 'grey', dots: true, labels: r.sweep.fixed.map((p) => `${p.setting}%`) }, { name: 'Forecast, by how much heavy cooking it allows for', points: line(r.sweep.smart), tone: 'blue', dots: true, labels: r.sweep.smart.map((p) => (p.setting === r.options.policy.cover ? 'In use' : '')) }]}
      summary="Trade-off between running out and ordering too early, for the fixed threshold and the forecast" />
  )
}

export function ForecastExample({ r, height }: { r: EvalResult; height?: number }) {
  const e = r.example
  const line = (a: number[]) => e.t.map((t, i) => [t, a[i]] as [number, number])
  const end = Math.max(...e.t, 1)
  return (
    <Chart height={height ?? 280} x={[Math.min(...e.t), end]} y={[0, Math.max(...e.p90, ...e.truth) * 1.05]} fmtX={(d) => `${Math.round(d)}`} fmtTip={(d) => `Day ${Math.round(d)}`} fmtY={(d) => `${+d.toFixed(1)}`} xLabel="Days since the cylinder was new (days of gas left, on the left axis)"
      bands={[{ name: 'Forecast range', tone: 'blue', points: e.t.map((t, i) => [t, e.p10[i], e.p90[i]]) }]}
      series={[{ name: 'Forecast', points: line(e.p50), tone: 'blue' }, { name: 'What really happened', points: line(e.truth), tone: 'ink', dashed: true }]}
      summary="One simulated cylinder: forecast days left against the truth, narrowing over time" />
  )
}

function Evidence({ r }: { r: EvalResult }) {
  const { calibration, noiseTests } = useStore((s) => s)
  const cal = assessCalibration(calibration)
  const noise = noiseTests.at(-1)
  const none = <Status tone="none">Not measured yet</Status>
  const ok = (pass: boolean, text: string) => <Status tone={pass ? 'good' : 'bad'}>{text}</Status>
  const o = r.overall
  return (
    <Table head={['Claim', 'Target', 'Simulation', 'Real rig']} rows={[
      ['Weight error on known masses', '50 g or less, 5 masses', `${grams(o.weightMaeKg)} average`, cal ? ok(cal.pass, `${grams(cal.maxErrorKg)} worst, ${cal.masses} masses`) : none],
      ['Noise at rest, filtered', '20 g or less', ok(r.signal.filteredStdKg <= 0.02, grams(r.signal.filteredStdKg, 1)), noise ? ok(noise.filteredStdKg <= 0.02, `${grams(noise.filteredStdKg, 1)} over ${noise.seconds} s`) : none],
      ['Knocks filtered out', '50 g shift or less', ok(r.signal.tapShiftKg <= 0.05, grams(r.signal.tapShiftKg)), none],
      ['Settles after adding 1 kg', 'Under 5 s', ok(r.signal.settleS < 5, `${r.signal.settleS.toFixed(1)} s`), none],
      ['Leaning ignored', 'All', ok(r.events.caught === r.events.leans, `${r.events.caught} of ${r.events.leans}`), none],
      ['Swaps spotted', 'All, no false alarms', ok(r.events.swapsCaught === r.events.swaps && !r.events.swapFalse, `${r.events.swapsCaught} of ${r.events.swaps}, ${r.events.swapFalse} false`), none],
      ['Forecast range is honest', 'About 80%', <Status tone={Math.abs(o.coverage - 0.8) <= 0.05 ? 'good' : Math.abs(o.coverage - 0.8) <= 0.15 ? 'warn' : 'bad'}>{pct(o.coverage)}</Status>, 'Needs a pilot'],
      ['Forecast error', 'As low as possible', h(o.maeHours), 'Needs a pilot'],
    ]} />
  )
}

export default function Evaluation() {
  const { evaluation: r, previous, evalProgress, evalOptions } = useStore((s) => s)
  const [o, setO] = useState(evalOptions)
  const put = (p: Partial<typeof o>) => setO({ ...o, ...p })
  const changed = JSON.stringify(o) !== JSON.stringify(evalOptions)
  if (!r) return <section className="band"><h1 className="page">Evaluation</h1><p className="lead">Simulating kitchens and scoring every forecast. {evalProgress ?? 0}% done.</p><progress max={100} value={evalProgress ?? 0} /></section>
  const all = r.overall
  const v1 = r.options.method === 'v1' ? r : previous
  const v2 = r.options.method === 'v2' ? r : previous
  const rows = [...r.scenarios, all]
  const beaten = r.scenarios.filter((s) => s.fixed.ranOut < s.smart.ranOut)
  const maxMae = Math.max(...r.byHorizon.map((b) => b.maeHours || 0))
  return (
    <div className={evalProgress !== null && evalProgress < 50 ? 'stale' : ''}>
      <section className="band field">
        <h1 className="page">Evaluation</h1>
        <p className="onpaper">{PROJECT.title}. {PROJECT.author}{PROJECT.institution && `, ${PROJECT.institution}`}. {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. {r.options.seeds} simulated kitchens of each type, {grams(r.options.noiseKg)} of sensor noise, delivery in {r.options.policy.leadHours} hours plus a {r.options.policy.marginHours}-hour margin, {pct(r.options.policy.alpha)} accepted risk.</p>
        <p className="lead">{all.smart.ranOut < all.fixed.ranOut ? `The forecast let ${all.smart.ranOut} of ${all.smart.runs} cylinders run out. A fixed ${r.options.thresholdPct}% alert let ${all.fixed.ranOut}.` : `With these settings the forecast doesn’t beat the fixed alert: ${all.smart.ranOut} cylinders ran out against ${all.fixed.ranOut}.`} Every number on this page is simulated unless it says otherwise.</p>
        <dl className="bigs">
          <div><dt>{h(all.maeHours)}</dt><dd>average miss on the run-out time, across {all.forecasts.toLocaleString('en-GB')} forecasts</dd></div>
          <div><dt>{pct(all.coverage)}</dt><dd>of true run-outs landed in the forecast range. 80% would be perfect.</dd></div>
          <div><dt>{h(r.byHorizon[0].maeHours)}</dt><dd>average miss in the last two days, when it matters most</dd></div>
        </dl>
        <div className="row"><button onClick={() => download('evaluation.md', toMarkdown(r, previous ?? undefined), 'text/markdown')}>Download report</button><button onClick={() => download('evaluation.json', JSON.stringify(r, null, 2), 'application/json')}>Raw results (JSON)</button><button onClick={() => print()}>Print</button></div>
      </section>

      <section className="band versus">
        <h2>Against the usual way</h2>
        <Figure wide title="Closer to the bottom left is better" note={`Each dot is one setting of the rule. Moving along a line trades running out for ordering too early. Too early means more than ${r.options.earlyDays} days before the gas would have finished.`}
          head={['Rule', 'Ran out', 'On time', 'Too early', 'Gas left at delivery']} rows={() => [...r.sweep.fixed.map((p) => [`Fixed ${p.setting}%`, p.ranOut, p.onTime, p.early, `${p.gasLeftPct.toFixed(0)}%`]), ...r.sweep.smart.map((p) => [`Forecast, covers ${p.setting} times normal use`, p.ranOut, p.onTime, p.early, `${p.gasLeftPct.toFixed(0)}%`])]}>
          <Tradeoff r={r} />
        </Figure>
        <div className="grid2">
          <div className="fig"><h3>When the delivery is late</h3><p>Orders go out expecting {r.options.policy.leadHours} hours, then the truck takes longer.</p>
            <Table head={['Late by', 'Ran out, forecast', `Ran out, fixed ${r.options.thresholdPct}%`]} rows={r.late.map((l) => [l.hours ? `${l.hours} hours` : 'On time', `${l.smart.ranOut} of ${l.smart.runs}`, `${l.fixed.ranOut} of ${l.fixed.runs}`])} /></div>
          <div className="fig"><h3>Why it plans for heavy cooking</h3><p>The first ordering rule trusted the forecast alone and accepted a 10% risk. On these kitchens {r.riskOnly.ranOut} of {r.riskOnly.runs} ran out. A forecast only knows the surprises it has already seen.</p><p>Now the gas left must also last the wait at {r.options.policy.cover} times normal use. That brings it to {all.smart.ranOut}, and {all.smart.early} deliveries come early, up from {r.riskOnly.early}. No rule can promise zero.</p></div>
        </div>
      </section>

      <section className="band tint honest">
        <h2>Is the forecast honest?</h2>
        <div className="grid2">
          <Figure title="When it says 80%, does it mean it?" note="On the diagonal, stated confidence matches reality." head={['Stated', 'Observed']} rows={() => r.reliability.map((p) => [pct(p.nominal), pct(p.observed)])}><Reliability r={r} /></Figure>
          <Figure title="One 12.5 kg household, start to finish" note="The range tightens as the kitchen becomes familiar." head={['Day', 'P10', 'P50', 'P90', 'Truth']} rows={() => r.example.t.map((t, i) => [`Day ${t}`, ...[r.example.p10[i], r.example.p50[i], r.example.p90[i], r.example.truth[i]].map((x) => x.toFixed(1))])}><ForecastExample r={r} /></Figure>
        </div>
        <div className="grid2">
          <Figure title="The nearer the end, the better the guess" note="Average miss, by how much time was really left." head={['Time left', 'Average miss', 'Forecasts']} rows={() => r.byHorizon.map((b) => [b.label, h(b.maeHours), b.n])}>
            <div className="hbars">{r.byHorizon.map((b) => <div key={b.label}><span>{b.label}</span><div><i style={{ width: `${((b.maeHours || 0) / maxMae) * 100}%` }} /></div><b>{h(b.maeHours)}</b></div>)}</div>
          </Figure>
          {v1 && v2 && <div className="fig"><h3>The first version was overconfident</h3><p>This evaluation caught it. The original design treated the daily rate as certain, so its range was far too narrow. The current one admits the rate is a guess too.</p>
            <Table head={['', 'Original', 'Current']} rows={[['Average miss', h(v1.overall.maeHours), h(v2.overall.maeHours)], ['Truth inside the range', pct(v1.overall.coverage), pct(v2.overall.coverage)], ['Ran out', `${v1.overall.smart.ranOut} of ${v1.overall.smart.runs}`, `${v2.overall.smart.ranOut} of ${v2.overall.smart.runs}`]]} /></div>}
        </div>
      </section>

      <section className="band bykitchen"><h2>By kitchen</h2>
        <Table head={['Scenario', 'Average miss', 'Bias', 'In range', 'Range width', 'Weight error', 'Ran out, forecast', `Ran out, fixed ${r.options.thresholdPct}%`]} rows={rows.map((s) => [s.name, h(s.maeHours), `${s.biasHours >= 0 ? '+' : '−'}${h(Math.abs(s.biasHours))}`, pct(s.coverage), h(s.widthHours), grams(s.weightMaeKg), `${s.smart.ranOut} of ${s.smart.runs}`, `${s.fixed.ranOut} of ${s.fixed.runs}`])} />
        {beaten.length > 0 && <p><b>The fixed alert wins for {beaten.map((s) => s.name.toLowerCase()).join(' and ')}.</b> There, {r.options.thresholdPct}% happens to be plenty of warning. The trouble is that the same setting fails other kitchens, and nobody knows in advance which one they are.</p>}
        <p className="muted">Positive bias means it promised more time than there was.</p>
      </section>

      <section className="band"><h2>Claims and evidence</h2><p>Simulation shows the method works. Only the last column shows the hardware does. Fill it from the <a href="#/bench">Bench</a>.</p><Evidence r={r} /></section>

      <section className="band tint noprint">
        <h2>Change the test</h2>
        <div className="sliders">
          <Slider id="e-seeds" label="Kitchens per scenario" value={o.seeds} min={10} max={100} step={10} show={String} onChange={(seeds) => put({ seeds })} />
          <Slider id="e-noise" label="Sensor noise" value={o.noiseKg} min={0} max={0.1} step={0.005} show={(v) => grams(v)} onChange={(noiseKg) => put({ noiseKg })} />
          <Slider id="e-thr" label="Fixed alert at" value={o.thresholdPct} min={5} max={60} step={5} show={(v) => `${v}%`} onChange={(thresholdPct) => put({ thresholdPct })} />
          <Slider id="e-lead" label="Delivery takes" value={o.policy.leadHours} min={6} max={120} step={6} show={(v) => `${v} hours`} onChange={(leadHours) => put({ policy: { ...o.policy, leadHours } })} />
          <Slider id="e-risk" label="Accepted risk" value={o.policy.alpha} min={0.02} max={0.4} step={0.01} show={pct} onChange={(alpha) => put({ policy: { ...o.policy, alpha } })} />
          <Slider id="e-cover" label="Gas left must cover" value={o.policy.cover} min={1} max={3} step={0.25} show={(v) => `${v}× normal use`} onChange={(cover) => put({ policy: { ...o.policy, cover } })} />
          <Slider id="e-early" label="Too early means over" value={o.earlyDays} min={1} max={10} step={1} show={(v) => `${v} days`} onChange={(earlyDays) => put({ earlyDays })} />
        </div>
        <Choice label="Forecast method" value={o.method} options={[['v2', 'Current method'], ['v1', 'Original method']]} onChange={(method) => put({ method })} />
        <div className="row"><button className="primary" disabled={evalProgress !== null} onClick={() => runEvaluation(o)}>{evalProgress !== null ? `Running, ${evalProgress}%` : changed ? 'Run with these settings' : 'Run again'}</button></div>
      </section>

      <section className="band"><h2>What this doesn’t prove</h2>
        <ul className="plain"><li>The simulator and the forecast come from the same project. These scores show the method works on this kind of cooking, not in real homes.</li><li>Real swaps and knocks will be messier than simulated ones.</li><li>Forecast settings were chosen on one set of simulated kitchens and scored here on a different set, so the results aren’t tuned to the test.</li><li>Every kitchen’s habits stay the same for the whole test. A household that suddenly doubles in size is not covered.</li></ul>
      </section>
    </div>
  )
}
