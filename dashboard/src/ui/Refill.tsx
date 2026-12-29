/** Ordering a refill, changing one that's on the way, and signing up for automatic refills. */
import { useState } from 'react'
import { canChange, CUTOFF_HOURS, hasBackup, slots, validPhone } from '../data/orders'
import { cancelOrder, moveOrder, openOrder, placeOrder, planFor, setPlan, useStore } from '../data/store'
import type { CylinderView } from '../data/view'
import { DAY_S } from '../engine/usage'
import { ConfirmButton, Status } from './bits'
import { date, dateTime, pct } from './format'

/** Reschedule or cancel. Shows what each later time risks, so nobody postpones into an empty cylinder unawares. */
export function OrderChange({ v }: { v: CylinderView }) {
  const s = useStore((x) => x)
  const [picked, setPicked] = useState('')
  const id = v.customer.id
  const order = openOrder(id)
  if (!order) return null
  if (!canChange(order, s.now)) return <p>Arrives {dateTime(order.arrivesAt)}. It’s less than {CUTOFF_HOURS} hours away, so it’s too late to change.</p>
  const options = slots(order, s.now, s.policy.leadHours, v.f)
  const choice = options.find((o) => String(o.at) === picked)
  return (
    <div className="change">
      <p>Arrives <b>{dateTime(order.arrivesAt)}</b>{order.moved && ', rescheduled'}. You can change this until {CUTOFF_HOURS} hours before.</p>
      <div className="row">
        <label className="sr" htmlFor={`slot-${id}`}>New delivery time</label>
        <select id={`slot-${id}`} value={choice ? picked : ''} onChange={(e) => setPicked(e.target.value)}>
          <option value="">Pick another time</option>
          {options.map((o) => <option key={o.at} value={o.at}>{dateTime(o.at)}{o.risk !== null && o.risk >= 0.05 ? `, ${pct(o.risk)} chance of running out first` : ''}</option>)}
        </select>
        <button disabled={!choice} onClick={() => { moveOrder(id, choice!.at); setPicked('') }}>Reschedule</button>
        <ConfirmButton sure="Yes, cancel it" onConfirm={() => cancelOrder(id)}>Cancel order</ConfirmButton>
      </div>
      {choice && choice.risk !== null && choice.risk >= 0.05 && <p><Status tone="warn">{pct(choice.risk)} chance the gas finishes before then</Status></p>}
    </div>
  )
}

export function Refills({ v }: { v: CylinderView }) {
  useStore((x) => x)
  const [tried, setTried] = useState(false)
  const id = v.customer.id
  const order = openOrder(id)
  const plan = planFor(id)
  const ready = hasBackup(plan)
  const phoneBad = plan.backupPhone !== '' && !validPhone(plan.backupPhone)
  return (
    <div className="fig">
      <h3>Refills</h3>
      {order ? <OrderChange v={v} /> : <div className="row"><button onClick={() => placeOrder(id)}>Order a refill</button></div>}
      <label className="switch" htmlFor="auto-me"><input id="auto-me" type="checkbox" role="switch" checked={plan.auto && ready} aria-describedby="auto-say" onChange={(e) => { setTried(true); if (ready || !e.target.checked) setPlan(id, { auto: e.target.checked, paused: false }) }} />Order refills for me</label>
      <div className="form">
        <label htmlFor="bk-name">Backup collector<input id="bk-name" autoComplete="off" maxLength={40} value={plan.backupName} aria-invalid={tried && plan.backupName.trim().length < 2} onChange={(e) => setPlan(id, { backupName: e.target.value })} /></label>
        <label htmlFor="bk-phone">Their phone<input id="bk-phone" type="tel" autoComplete="off" maxLength={18} placeholder="024 000 0000" value={plan.backupPhone} aria-invalid={phoneBad || (tried && !ready && !plan.backupPhone)} onChange={(e) => setPlan(id, { backupPhone: e.target.value })} /></label>
      </div>
      <div id="auto-say" role="status">
        {plan.auto && plan.paused ? <p><Status tone="warn">Paused, because you cancelled the last one</Status> {v.f && `The gas should last until about ${date(v.now + v.f.p50 * DAY_S)}. `}Automatic refills start again after your next refill. <button className="quiet" onClick={() => setPlan(id, { paused: false })}>Start again now</button></p>
          : plan.auto && ready ? <p>On. If nobody’s home, the depot calls {plan.backupName.trim()}. You can cancel or move any order.</p>
            : phoneBad ? <p><Status tone="warn">Check the phone number. It needs 10 digits, like 024 000 0000.</Status></p>
              : tried && !ready ? <p><Status tone="warn">Add a backup collector’s name and phone first</Status></p>
                : <p className="muted">Automatic refills need someone who can take the cylinder when you’re out. Ask them first. In this demo nothing is sent or saved.</p>}
      </div>
    </div>
  )
}
