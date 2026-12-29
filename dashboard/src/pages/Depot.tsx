import { useState } from 'react'
import { FLEET } from '../data/fleet'
import { devices, liveView, openOrder, persist, placeOrder, planFor, set, setAutoForAll, simView, useStore } from '../data/store'
import { hasBackup, ordersItself } from '../data/orders'
import { orderDue, STALE_DAYS } from '../data/view'
import { chanceEmptyWithin, waitDays } from '../engine/forecast'
import { DAY_S } from '../engine/usage'
import { Slider, Status, type Tone } from '../ui/bits'
import { OrderChange } from '../ui/Refill'
import { date, dateTime, days, kg, pct, shortDate } from '../ui/format'

const HORIZON = 21
const x = (d: number) => `${Math.min(100, Math.max(0, (d / HORIZON) * 100))}%`

export default function Depot() {
  const s = useStore((st) => st)
  const [area, setArea] = useState('')
  const [sms, setSms] = useState('')
  const [change, setChange] = useState('')
  const plans = Object.values(s.plans)
  const eligible = plans.filter(hasBackup)
  const allAuto = eligible.length > 0 && eligible.every((p) => p.auto)
  const lead = waitDays(s.policy)
  const live = s.source === 'live'
  const views = live ? [...devices.keys()].flatMap((id) => { const v = liveView(id); return v ? [{ id, c: { ...v.customer, area: id }, v }] : [] }) : FLEET.map((c) => ({ id: c.id, c, v: simView(c.id) }))
  const rows = views.map((r) => {
    const sized = !live || !!s.specs[r.id] // without the cylinder's size, any advice would be a guess
    const known = sized ? orderDue(r.v, s.policy) : null
    return { ...r, sized, order: live ? undefined : openOrder(r.id), known: known !== null, due: r.v.remainingKg <= 0.2 && known !== null ? -99 : known ?? 99, now: known !== null && known <= 0 }
  }).sort((a, b) => a.due - b.due)
  const shown = rows.filter((r) => !area || r.c.area === area)
  const areas = [...new Set(FLEET.map((c) => c.area))].sort()
  const soon = rows.filter((r) => !r.order && r.due < 2)
  const trips = areas.map((a) => ({ area: a, stops: soon.filter((r) => r.c.area === a) })).filter((t) => t.stops.length > 1 && t.stops.some((r) => r.now))
  const urgent = soon.filter((r) => r.now).length
  const base = live ? Date.now() / 1000 : s.now
  const picked = rows.find((r) => r.id === sms)
  const put = (patch: Partial<typeof s.policy>) => persist('policy', { ...s.policy, ...patch })
  const message = picked && (picked.order
    ? `Runout: your ${picked.c.capacityKg} kg refill is on its way and should arrive ${dateTime(picked.order.arrivesAt)}. Reply MOVE or CANCEL to change it.${hasBackup(planFor(picked.id)) ? ` If you're out, we'll call ${planFor(picked.id).backupName.trim()}.` : ''}`
    : `Runout: you have about ${kg(picked.v.remainingKg)} of gas${picked.v.f ? `, enough until around ${date(base + picked.v.f.p50 * DAY_S)}` : ''}. ${picked.now ? 'Reply YES to order a refill now.' : 'No need to order yet.'}`)
  return (
    <>
      <section className="band tight">
        <h1 className="page">Depot</h1>
        <p className="lead">{!rows.length ? 'Every scale appears here once it sends a reading.' : urgent ? `${urgent} of ${rows.length} ${live ? 'scales' : 'customers'} need an order now.` : 'Nobody needs an order right now.'}{rows.length > 1 && ' Sorted by who can wait the least.'}</p>
        {live && <p><Status tone={s.connection === 'connected' ? 'good' : 'bad'}>{s.connection === 'connected' ? `${rows.length} live ${rows.length === 1 ? 'scale' : 'scales'}` : 'Not connected to the broker'}</Status></p>}
        {s.source === 'replay' && <p><Status tone="warn">A recording is one cylinder, so this page shows the simulated customers</Status></p>}
        {!live && <div className="bar">
          <button className="primary" onClick={() => set({ playing: !s.playing })}>{s.playing ? 'Pause' : 'Play'}</button>
          <output className="clock">{dateTime(s.now)}</output>
          <label className="switch" htmlFor="auto"><input id="auto" type="checkbox" role="switch" checked={allAuto} onChange={(e) => setAutoForAll(e.target.checked)} />Order automatically</label>
          <label htmlFor="area" className="sr">Area</label><select id="area" value={area} onChange={(e) => setArea(e.target.value)}><option value="">All areas</option>{areas.map((a) => <option key={a}>{a}</option>)}</select>
        </div>}
        {!live && <p className="muted">Automatic orders need a backup collector. {eligible.length} of {plans.length} customers have named one. Add or change them on Monitor.</p>}
        <div className="sliders">
          <Slider id="lead" label="Delivery takes" value={s.policy.leadHours} min={6} max={120} step={6} show={(v) => `${v} hours`} onChange={(leadHours) => put({ leadHours })} />
          <Slider id="margin" label="Safety margin" value={s.policy.marginHours} min={0} max={48} step={6} show={(v) => `${v} hours`} onChange={(marginHours) => put({ marginHours })} />
          <Slider id="risk" label="Accepted risk of running out" value={s.policy.alpha} min={0.02} max={0.4} step={0.01} show={pct} onChange={(alpha) => put({ alpha })} />
          <Slider id="cover" label="Gas left must cover" value={s.policy.cover} min={1} max={3} step={0.25} show={(v) => `${v}× normal use`} onChange={(cover) => put({ cover })} />
        </div>
      </section>
      {rows.length > 0 && <section className="band">
        <ul className="legend"><li><i className="key area t-red" />Too late to deliver</li><li><i className="key area t-blue" />Likely run-out (P10 to P90)</li><li><i className="key line t-blue" />Best guess</li></ul>
        <div className="wall">
          <div className="wallhead" aria-hidden="true"><span /><div>{[0, 7, 14, 21].map((d) => <span key={d} style={{ left: x(d) }}>{d ? shortDate(base + d * DAY_S) : 'Now'}</span>)}</div><span /></div>
          {shown.map(({ id, c, v, sized, order, known, due, now }) => {
            const f = sized ? v.f : null
            const tone: Tone = order || !known ? 'none' : now ? 'bad' : due < 2 ? 'warn' : 'good'
            return (
              <div className="wallrow" key={id}>
                <div><a href="#/monitor" onClick={() => set(live ? { device: id } : { selected: id, source: 'sim' })}>{c.name}</a><span className="muted">{live && c.name === c.area ? '' : `${c.area}, `}{sized ? `${kg(v.remainingKg)} of ${c.capacityKg}` : 'size not set'}{v.staleDays > STALE_DAYS && `, quiet for ${days(v.staleDays)}`}{!live && ordersItself(planFor(id)) && ', automatic'}{!live && planFor(id).auto && planFor(id).paused && ', automatic paused'}</span></div>
                <div className="lane" role="img" aria-label={f ? `Runs out in ${days(f.p50)}, between ${days(f.p10)} and ${days(f.p90)}. ${pct(chanceEmptyWithin(f, lead))} chance before a delivery could arrive.` : 'No forecast'}>
                  <i className="late" style={{ width: x(lead) }} />
                  {f && f.p10 > HORIZON && <span className="beyond">After {shortDate(base + HORIZON * DAY_S)}</span>}
                  {f && f.p10 <= HORIZON && <><i className="span" style={{ left: x(f.p10), width: `calc(${x(f.p90)} - ${x(f.p10)})` }} />{f.p50 <= HORIZON && <i className="best" style={{ left: x(f.p50) }} />}</>}
                </div>
                <div className="act">
                  <Status tone={tone}>{order ? `Arrives ${dateTime(order.arrivesAt)}` : !sized ? 'Set its size on Monitor' : v.absent ? 'No cylinder' : v.remainingKg <= 0.2 ? 'Empty, order now' : now ? 'Order now' : f ? `Order by ${shortDate(base + due * DAY_S)}` : 'Learning'}</Status>
                  <span className="row">{!live && (order ? <button aria-expanded={change === id} onClick={() => setChange(change === id ? '' : id)}>Change</button> : <button onClick={() => placeOrder(id)}>Order</button>)}<button className="quiet" disabled={!sized} aria-pressed={sms === id} onClick={() => setSms(sms === id ? '' : id)}>See SMS</button></span>
                </div>
                {change === id && order && <div className="smsrow"><OrderChange v={v} /></div>}
                {sms === id && message && <div className="smsrow"><blockquote className="sms">{message}</blockquote><p className="muted">What {c.name} would read. {message.length} characters, {Math.ceil(message.length / 160)} SMS. Preview only, nothing is sent.</p></div>}
              </div>
            )
          })}
        </div>
        {live && <p className="muted">Set each cylinder’s name and size on Monitor. Ordering from here needs the backend, so for now this page only tells you when.</p>}
      </section>}
      {!live && <section className="band tint split topalign">
        <div><h2>One trip, several kitchens</h2>
          {trips.length ? trips.map((t) => <div className="trip" key={t.area}><h3>{t.area}</h3><p>{t.stops.map((r) => r.c.name).join(', ')} {t.stops.length === 2 ? 'both' : 'all'} need gas within two days.</p><button onClick={() => t.stops.forEach((r) => placeOrder(r.c.id))}>Order all {t.stops.length}</button></div>) : <p>No area has two customers due together yet. Let time run, or accept less risk.</p>}
        </div>
        <div><h2>Orders</h2>
          {s.orders.length ? <ul className="orders">{[...s.orders].reverse().slice(0, 12).map((o) => <li key={o.customerId + o.placedAt}><b>{FLEET.find((c) => c.id === o.customerId)!.name}</b> ordered {o.automatic ? 'automatically ' : ''}{dateTime(o.placedAt)}, {o.status === 'cancelled' ? 'cancelled' : `${o.status === 'delivered' ? 'delivered' : o.moved ? 'moved to' : 'due'} ${dateTime(o.arrivesAt)}`}</li>)}</ul> : <p>None yet. Press Order beside a customer, or switch on automatic ordering.</p>}
        </div>
      </section>}
    </>
  )
}
