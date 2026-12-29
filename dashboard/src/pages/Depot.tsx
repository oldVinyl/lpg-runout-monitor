import { useState } from 'react'
import { FLEET } from '../data/fleet'
import { openOrder, persist, placeOrder, set, simView, useStore } from '../data/store'
import { chanceEmptyWithin, orderInDays, shouldOrder } from '../engine/forecast'
import { DAY_S } from '../engine/usage'
import { Slider, Status, type Tone } from '../ui/bits'
import { date, dateTime, days, kg, pct, shortDate } from '../ui/format'

const HORIZON = 21
const x = (d: number) => `${Math.min(100, Math.max(0, (d / HORIZON) * 100))}%`

export default function Depot() {
  const s = useStore((st) => st)
  const [area, setArea] = useState('')
  const [sms, setSms] = useState('')
  const lead = (s.policy.leadHours + s.policy.marginHours) / 24
  const rows = FLEET.map((c) => {
    const v = simView(c.id)
    const order = openOrder(c.id)
    const due = v.f ? orderInDays(v.f, s.policy) : v.remainingKg <= 0.2 ? -99 : 99
    const now = v.remainingKg <= 0.2 || (v.f ? shouldOrder(v.f, s.policy) : false)
    return { c, v, order, due, now }
  }).sort((a, b) => a.due - b.due)
  const shown = rows.filter((r) => !area || r.c.area === area)
  const areas = [...new Set(FLEET.map((c) => c.area))].sort()
  const soon = rows.filter((r) => !r.order && r.due < 2)
  const trips = areas.map((a) => ({ area: a, stops: soon.filter((r) => r.c.area === a) })).filter((t) => t.stops.length > 1 && t.stops.some((r) => r.now))
  const picked = rows.find((r) => r.c.id === sms)
  const put = (patch: Partial<typeof s.policy>) => persist('policy', { ...s.policy, ...patch })
  const message = picked && (picked.order
    ? `Runout: your ${picked.c.capacityKg} kg refill is on its way and should arrive ${dateTime(picked.order.arrivesAt)}.`
    : `Runout: you have about ${kg(picked.v.remainingKg)} of gas${picked.v.f ? `, enough until around ${date(s.now + picked.v.f.p50 * DAY_S)}` : ''}. ${picked.now ? 'Reply YES to order a refill now.' : 'No need to order yet.'}`)
  return (
    <>
      <section className="band tight">
        <h1 className="page">Depot</h1>
        <p className="lead">{soon.filter((r) => r.now).length ? `${soon.filter((r) => r.now).length} of ${FLEET.length} customers need an order now.` : `Nobody needs an order right now.`} Sorted by who can wait the least.</p>
        {s.source !== 'sim' && <p><Status tone="warn">This page always shows the simulated customers</Status></p>}
        <div className="bar">
          <button className="primary" onClick={() => set({ playing: !s.playing })}>{s.playing ? 'Pause' : 'Play'}</button>
          <output className="clock">{dateTime(s.now)}</output>
          <label className="switch" htmlFor="auto"><input id="auto" type="checkbox" role="switch" checked={s.autoOrder} onChange={(e) => set({ autoOrder: e.target.checked })} />Order automatically</label>
          <label htmlFor="area" className="sr">Area</label><select id="area" value={area} onChange={(e) => setArea(e.target.value)}><option value="">All areas</option>{areas.map((a) => <option key={a}>{a}</option>)}</select>
        </div>
        <div className="sliders">
          <Slider id="lead" label="Delivery takes" value={s.policy.leadHours} min={6} max={120} step={6} show={(v) => `${v} hours`} onChange={(leadHours) => put({ leadHours })} />
          <Slider id="margin" label="Safety margin" value={s.policy.marginHours} min={0} max={48} step={6} show={(v) => `${v} hours`} onChange={(marginHours) => put({ marginHours })} />
          <Slider id="risk" label="Accepted risk of running out" value={s.policy.alpha} min={0.02} max={0.4} step={0.01} show={pct} onChange={(alpha) => put({ alpha })} />
        </div>
      </section>
      <section className="band">
        <ul className="legend"><li><i className="key area t-red" />Too late to deliver</li><li><i className="key area t-blue" />Likely run-out (P10 to P90)</li><li><i className="key line t-blue" />Best guess</li></ul>
        <div className="wall">
          <div className="wallhead" aria-hidden="true"><span /><div>{[0, 7, 14, 21].map((d) => <span key={d} style={{ left: x(d) }}>{d ? shortDate(s.now + d * DAY_S) : 'Now'}</span>)}</div><span /></div>
          {shown.map(({ c, v, order, due, now }) => {
            const f = v.f
            const tone: Tone = order ? 'none' : now ? 'bad' : due < 2 ? 'warn' : 'good'
            return (
              <div className="wallrow" key={c.id}>
                <div><a href="#/monitor" onClick={() => set({ selected: c.id, source: 'sim' })}>{c.name}</a><span className="muted">{c.area}, {kg(v.remainingKg)} of {c.capacityKg}</span></div>
                <div className="lane" role="img" aria-label={f ? `Runs out in ${days(f.p50)}, between ${days(f.p10)} and ${days(f.p90)}. ${pct(chanceEmptyWithin(f, lead))} chance before a delivery could arrive.` : 'No forecast'}>
                  <i className="late" style={{ width: x(lead) }} />
                  {f && f.p10 > HORIZON && <span className="beyond">After {shortDate(s.now + HORIZON * DAY_S)}</span>}
                  {f && f.p10 <= HORIZON && <><i className="span" style={{ left: x(f.p10), width: `calc(${x(f.p90)} - ${x(f.p10)})` }} />{f.p50 <= HORIZON && <i className="best" style={{ left: x(f.p50) }} />}</>}
                </div>
                <div className="act">
                  <Status tone={tone}>{order ? `Arrives ${dateTime(order.arrivesAt)}` : v.remainingKg <= 0.2 ? 'Empty' : now ? 'Order now' : f ? `Order by ${shortDate(s.now + due * DAY_S)}` : 'Learning'}</Status>
                  <span className="row"><button disabled={!!order} onClick={() => placeOrder(c.id)}>{order ? (order.automatic ? 'Auto-ordered' : 'Ordered') : 'Order'}</button><button className="quiet" aria-pressed={sms === c.id} onClick={() => setSms(sms === c.id ? '' : c.id)}>See SMS</button></span>
                </div>
                {sms === c.id && message && <div className="smsrow"><blockquote className="sms">{message}</blockquote><p className="muted">What {c.name} would read. {message.length} characters, {Math.ceil(message.length / 160)} SMS. Preview only, nothing is sent.</p></div>}
              </div>
            )
          })}
        </div>
      </section>
      <section className="band tint split topalign">
        <div><h2>One trip, several kitchens</h2>
          {trips.length ? trips.map((t) => <div className="trip" key={t.area}><h3>{t.area}</h3><p>{t.stops.map((r) => r.c.name).join(', ')} {t.stops.length === 2 ? 'both' : 'all'} need gas within two days.</p><button onClick={() => t.stops.forEach((r) => placeOrder(r.c.id))}>Order all {t.stops.length}</button></div>) : <p>No area has two customers due together yet. Let time run, or accept less risk.</p>}
        </div>
        <div><h2>Orders</h2>
          {s.orders.length ? <ul className="orders">{[...s.orders].reverse().slice(0, 12).map((o) => <li key={o.customerId + o.placedAt}><b>{FLEET.find((c) => c.id === o.customerId)!.name}</b> ordered {o.automatic ? 'automatically ' : ''}{dateTime(o.placedAt)}, {o.delivered ? 'delivered' : 'due'} {dateTime(o.arrivesAt)}</li>)}</ul> : <p>None yet. Press Order beside a customer, or switch on automatic ordering.</p>}
        </div>
      </section>
    </>
  )
}
