import { useEffect, useState } from 'react'
import { trackToCsv, download, localDate } from '../data/csv'
import { FLEET } from '../data/fleet'
import { currentView, devices, leanNow, persist, resetSim, sendCommand, set, specFor, swapNow, toggleNetwork, useStore } from '../data/store'
import { newCylinder, STALE_DAYS, type CylinderView } from '../data/view'
import { indexAt } from '../engine/estimate'
import { DAY_S } from '../engine/usage'
import { Figure, Table } from '../ui/Chart'
import { Choice, ConfirmButton, CylinderRecord, RemainingChart, Slider, Status, verdict } from '../ui/bits'
import { ago, date, dateTime, days, kg, pct, timeS } from '../ui/format'
import { Refills } from '../ui/Refill'
import { ScopeChart } from '../ui/Scope'

const EVENT = { refill: 'New or refilled cylinder', removed: 'Cylinder taken off', drop: 'Sudden drop, not cooking', disturbance: 'Bumped or leaned on, ignored' }

function Transport() {
  const s = useStore((x) => x)
  return (
    <div className="bar">
      <label htmlFor="cust" className="sr">Customer</label>
      <select id="cust" value={s.selected} onChange={(e) => set({ selected: e.target.value, notice: '' })}>{FLEET.map((c) => <option key={c.id} value={c.id}>{c.name}, {c.capacityKg} kg</option>)}</select>
      <button className="primary" onClick={() => set({ playing: !s.playing })}>{s.playing ? 'Pause' : 'Play'}</button>
      <Choice label="Speed" value={s.speed} options={[[1800, 'Slow'], [14400, 'Fast'], [86400, 'A day a second']]} onChange={(speed) => set({ speed, playing: true })} />
      <output className="clock">{dateTime(s.now)}</output>
      <button className="quiet" onClick={resetSim}>Start over</button>
    </div>
  )
}

function ReplayBar() {
  const s = useStore((x) => x)
  if (!s.replay) return null
  const t = s.replay.track.t
  return <div className="bar"><b>{s.replay.name}</b><div className="grow"><Slider id="scrub" label="Position" value={s.replayAt} min={t[0]} max={t[t.length - 1]} step={60} show={dateTime} onChange={(replayAt) => set({ replayAt })} /></div></div>
}

function LiveBar() {
  const s = useStore((x) => x)
  return (
    <div className="bar">
      {devices.size > 0 && <><label htmlFor="dev" className="sr">Device</label><select id="dev" value={s.device} onChange={(e) => set({ device: e.target.value })}>{[...devices.keys()].map((d) => <option key={d} value={d}>{specFor(d).label === d ? d : `${specFor(d).label} (${d})`}</option>)}</select></>}
      <Status tone={s.connection === 'connected' ? 'good' : s.connection === 'connecting' ? 'warn' : 'bad'}>{{ connected: 'Connected to the broker', connecting: 'Connecting', lost: 'Broker lost, retrying', off: 'Not connected' }[s.connection]}</Status>
      {devices.get(s.device)?.last?.sim && <Status tone="warn">This device is simulated</Status>}
    </div>
  )
}

function CylinderForm({ id }: { id: string }) {
  const specs = useStore((s) => s.specs)
  const spec = specFor(id)
  const put = (patch: Partial<typeof spec>) => persist('specs', { ...specs, [id]: { ...spec, ...patch } })
  const number = (key: 'capacityKg' | 'tareKg', label: string, max: number) => (
    <label htmlFor={`f-${key}`}>{label}<input id={`f-${key}`} type="number" inputMode="decimal" min={0.1} max={max} step={0.1} defaultValue={spec[key]} key={id + key} onChange={(e) => { const n = Number(e.target.value); if (n > 0 && n <= max) put(key === 'tareKg' ? { tareKg: n, checkedAt: Math.floor(Date.now() / 1000) } : { [key]: n }) }} /></label>
  )
  return (
    <div className="form">
      <label htmlFor="f-label">Name<input id="f-label" key={id} defaultValue={spec.label} maxLength={40} onChange={(e) => put({ label: e.target.value || 'My cylinder' })} /></label>
      {number('capacityKg', 'Gas when full, kg', 50)}
      {number('tareKg', 'Empty weight (TW), kg', 60)}
    </div>
  )
}

function LiveHealth() {
  const { device } = useStore((s) => s)
  const [, beat] = useState(0)
  const [msg, setMsg] = useState('')
  const [mass, setMass] = useState('5')
  useEffect(() => { const t = setInterval(() => beat((x) => x + 1), 1000); return () => clearInterval(t) }, [])
  const d = devices.get(device)
  if (!d?.last) return null
  const m = d.last
  const age = d.lastArrival ? (Date.now() - d.lastArrival) / 1000 : Infinity
  const send = (c: string) => sendCommand(device, c).then(() => setMsg(`Sent "${c}" to ${device}. Watch the weight to confirm it took effect.`), (e: Error) => setMsg(e.message))
  const recent = d.history.slice(-240).filter((x) => x.ts > m.ts - 600)
  return (
    <>
      <dl className="facts">
        <div><dt>Device</dt><dd>{d.online === false ? <Status tone="bad">Offline</Status> : age < 150 ? <Status tone="good">Online</Status> : <Status tone="warn">Quiet</Status>}</dd></div>
        <div><dt>Last message</dt><dd>{Number.isFinite(age) ? ago(age) : `saved, ${dateTime(m.ts)}`}</dd></div>
        <div><dt>On the scale</dt><dd>{kg(m.filteredKg, 3)}</dd></div>
        <div><dt>Reading</dt><dd>{m.event ? <Status tone="warn">Disturbed</Status> : m.stable ? <Status tone="good">Stable</Status> : <Status tone="none">Settling</Status>}</dd></div>
        <div><dt>Temperature</dt><dd>{m.tempC === null ? 'No sensor' : `${m.tempC.toFixed(1)} °C`}</dd></div>
        <div><dt>Messages</dt><dd>{d.received.toLocaleString('en-GB')} received, {d.missing} missing, {d.duplicates} repeated</dd></div>
        {d.rejected > 0 && <div><dt>Unreadable</dt><dd>{d.rejected} messages ignored</dd></div>}
      </dl>
      <div className="grid2">
        <Figure title="Raw against filtered" note={`The last ${recent.length} messages, up to ${timeS(m.ts)}.`} head={['Time', 'Raw', 'Filtered']} rows={() => recent.slice(-50).reverse().map((x) => [timeS(x.ts), kg(x.grossKg, 3), kg(x.filteredKg, 3)])}>
          {recent.length > 1 && <ScopeChart log={recent.map((x) => ({ ts: x.ts, raw: x.grossKg, filtered: x.filteredKg }))} />}
        </Figure>
        <div className="fig">
          <h3>Rig commands</h3>
          <p>These change the calibration stored on the device.</p>
          <div className="row"><ConfirmButton sure="Platform empty? Zero it" onConfirm={() => send('tare')}>Zero the scale</ConfirmButton></div>
          <div className="form"><label htmlFor="calkg">Known mass on the scale, kg<input id="calkg" type="number" min="0.1" max="50" step="0.001" value={mass} onChange={(e) => setMass(e.target.value)} /></label></div>
          <div className="row"><ConfirmButton disabled={!(Number(mass) > 0 && Number(mass) <= 50)} sure={`Calibrate to ${mass} kg`} onConfirm={() => send(`cal:${Number(mass)}`)}>Calibrate</ConfirmButton></div>
          <p role="status">{msg}</p>
        </div>
      </div>
    </>
  )
}

function Experiments({ v }: { v: CylinderView }) {
  const s = useStore((x) => x)
  const cut = s.cut?.id === v.customer.id
  return (
    <div className="fig">
      <h3>Try to break it</h3>
      <div className="row">
        <button onClick={() => { leanNow(v.customer.id); set({ playing: true }) }}>Lean on it</button>
        <button onClick={() => { swapNow(v.customer.id); set({ playing: true, notice: 'Cylinder swapped for a full one. It should be recognised within three readings.' }) }}>Swap the cylinder</button>
        <button disabled={!!s.cut && !cut} onClick={() => toggleNetwork(v.customer.id)}>{cut ? 'Restore the network' : 'Cut the network'}</button>
      </div>
      <p role="status">{cut ? `Offline since ${dateTime(s.cut!.from)}. ${Math.min(500, Math.floor((s.now - s.cut!.from) / 60))} of 500 readings buffered.` : s.notice}</p>
    </div>
  )
}

export default function Monitor() {
  const s = useStore((x) => x)
  const [range, setRange] = useState(14)
  const v = currentView()
  const ext = s.source === 'live' ? s.device : 'replay'
  return (
    <>
      <section className="band tight">
        <h1 className="page">Monitor</h1>
        {s.source === 'sim' ? <Transport /> : s.source === 'live' ? <LiveBar /> : <ReplayBar />}
      </section>
      {!v || v.index < 0 ? (
        <section className="band empty-state">
          <h2>{s.source === 'live' ? 'Waiting for the scale' : 'No recording loaded'}</h2>
          <p>{s.source === 'live' ? (s.connectionError || 'Connected devices appear here as soon as they send a reading.') : 'Choose a CSV file to replay it here.'}</p>
          <button className="primary" onClick={() => dispatchEvent(new Event('runout:source'))}>Choose a data source</button>
        </section>
      ) : <Body v={v} range={range} setRange={setRange} ext={ext} />}
    </>
  )
}

function Body({ v, range, setRange, ext }: { v: CylinderView; range: number; setRange: (n: number) => void; ext: string }) {
  const s = useStore((x) => x)
  const say = verdict(v, s.policy)
  const from = range ? v.now - range * DAY_S : (v.a.t[0] ?? 0)
  const { f } = v
  const scale = v.a.net[v.index] + v.customer.tareKg // NaN while disturbed, which passes both checks below
  const spare = scale - v.customer.tareKg - v.customer.capacityKg
  const { absent } = v
  const unsized = s.source !== 'sim' && !s.specs[ext]
  const fresh = s.source === 'live' && !unsized && !absent ? newCylinder(v, s.specs[ext].checkedAt) : null
  const misfit = s.source === 'sim' || fresh ? '' : unsized ? 'Enter this cylinder’s size and empty weight below. Until then, the gas figure is a guess.' : spare > 0.3 ? `The scale reads ${kg(scale)}, more than this cylinder can weigh. Check the sizes under “This cylinder”.` : absent ? `The scale reads ${kg(scale)}, less than the empty cylinder. Is it on the scale?` : ''
  const events = [...v.changes].reverse().slice(0, 40)
  const daily = v.daily.slice(-(range || 60))
  const max = Math.max(...daily.map((d) => d.kg), 0.1)
  const sim = s.source === 'sim'
  const track = sim ? s.runs[s.selected] : null
  return (
    <>
      <section className="band field now">
        <CylinderRecord v={v} policy={s.policy} />
        <div className="readout">
          <p className="hero-num">{f ? days(f.p50) : absent ? 'No cylinder' : v.remainingKg <= 0.2 ? 'Empty' : 'Learning'}</p>
          <p className="lead">{f ? <>of gas left, most likely until <b>{date(v.now + f.p50 * DAY_S)}</b>. Between {date(v.now + f.p10 * DAY_S)} and {date(v.now + f.p90 * DAY_S)}.</> : v.remainingKg <= 0.2 ? (absent ? 'Nothing to forecast until a cylinder is on the scale.' : 'Nothing left to burn. The forecast starts again with the next cylinder.') : `${kg(v.remainingKg, 2)} left. A date needs a full day of cooking first.`}</p>
          {v.staleDays > STALE_DAYS && <p><Status tone="warn">No reading for {days(v.staleDays)}. This assumes normal cooking since then.</Status></p>}
          {misfit && <p><Status tone="warn">{misfit}</Status></p>}
          {fresh && <div className="fresh"><p><Status tone="warn">New cylinder on {dateTime(fresh.at)}. Is its empty weight still {kg(v.customer.tareKg)}?</Status></p>
            <p>Read the TW on its collar. If it came full, that should be about {kg(fresh.tareIfFull)}. If it’s different, change it under “This cylinder”.</p>
            <button onClick={() => persist('specs', { ...s.specs, [ext]: { ...s.specs[ext], checkedAt: Math.floor(Date.now() / 1000) } })}>It’s the same</button></div>}
          {f?.lowConfidence && <p><Status tone="warn">Low confidence: {f.historyDays} of 3 days learned</Status></p>}
          {!absent && !unsized && <div className={`verdict ${say.tone}`}><Status tone={say.tone}>{say.title}</Status><p>{say.detail}</p></div>}
          <dl className="facts">
            <div><dt>Gas left</dt><dd>{kg(v.remainingKg, 2)}, {pct(v.fraction)}</dd></div>
            <div><dt>Usual day</dt><dd>{f ? kg(f.ratePerDay, 2) : 'Unknown'}</dd></div>
            <div><dt>Burner</dt><dd>{v.burning && !absent ? 'Cooking now' : 'Off'}</dd></div>
            {sim && <div><dt>Last reading</dt><dd>{v.lastAt ? ago(v.now - v.lastAt) : 'None'}</dd></div>}
            {v.tempC !== null && sim && <div><dt>Temperature</dt><dd>{v.tempC.toFixed(1)} °C</dd></div>}
          </dl>
        </div>
      </section>
      <section className="band">
        {sim ? <div className="grid2"><Refills key={v.customer.id} v={v} /><Experiments v={v} /></div> : s.source === 'live' && <LiveHealth />}
        {!sim && <div className="fig"><h3>This cylinder</h3><CylinderForm id={ext} /></div>}
        <div className="row filters"><Choice label="Range" value={range} options={[[1, 'Day'], [7, 'Week'], [14, '2 weeks'], [0, 'All']]} onChange={setRange} />
          {track && <button className="quiet push" onClick={() => download(`${s.selected}_${localDate()}.csv`, trackToCsv(track, s.now))}>Download readings (CSV)</button>}</div>
        <Figure title="Gas remaining, and where it’s heading" note="The solid line is measured. The fan is the forecast, and it narrows as the cylinder empties." head={['End of day', 'Gas remaining']} rows={() => daily.map((d) => [date(d.day), kg(v.a.remaining[Math.max(0, indexAt(v.a.t, d.day + DAY_S - 1))], 2)])}>
          <RemainingChart v={v} policy={s.policy} from={from} />
        </Figure>
        <div className="grid2">
          <Figure title="Gas used each day" head={['Day', 'Gas used']} rows={() => daily.map((d) => [date(d.day), kg(d.kg, 2)])}>
            {daily.length ? <div className="cols tall" role="img" aria-label={`Daily use, highest ${kg(max, 2)}`}>{daily.map((d) => <div key={d.day} title={`${date(d.day)}: ${kg(d.kg, 2)}`}><i style={{ height: `${(d.kg / max) * 100}%` }} />{daily.length <= 21 && <span>{date(d.day)[0]}</span>}</div>)}</div> : <p className="empty">Shows after the first complete day.</p>}
            {daily.length > 0 && <p className="muted">Busiest day: {kg(max, 2)}.</p>}
          </Figure>
          <div className="fig"><h3>What the scale noticed</h3>
            {events.length ? <div className="log"><Table head={['When', 'What', 'Jump']} rows={events.map((e) => [dateTime(e.at), EVENT[e.kind], `${e.kg > 0 ? '+' : '−'}${Math.abs(e.kg).toFixed(1)} kg`])} /></div> : <p className="empty">Nothing unusual yet.</p>}</div>
        </div>
      </section>
    </>
  )
}
