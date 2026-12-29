/** Refill orders and automatic-refill plans. The rules only; the state lives in store.ts. */
import { chanceEmptyWithin, type Forecast } from '../engine/forecast'
import { DAY_S } from '../engine/usage'

export interface Order {
  customerId: string
  placedAt: number
  arrivesAt: number
  automatic: boolean
  status: 'open' | 'delivered' | 'cancelled'
  moved?: boolean
}

/** Automatic refills need someone who can take the cylinder when the customer is out. */
export interface Plan {
  auto: boolean
  paused: boolean // after a cancelled automatic order, until the next refill
  backupName: string
  backupPhone: string
}
export const NO_PLAN: Plan = { auto: false, paused: false, backupName: '', backupPhone: '' }

/** Ghanaian numbers: 0XX XXX XXXX or +233 XX XXX XXXX. */
export const validPhone = (text: string) => /^(0|\+233)\d{9}$/.test(text.replace(/[\s-]/g, ''))
export const hasBackup = (p: Plan) => p.backupName.trim().length >= 2 && validPhone(p.backupPhone)
export const ordersItself = (p: Plan) => p.auto && !p.paused && hasBackup(p)

export const CUTOFF_HOURS = 6 // after this the cylinder is on the truck
export const canChange = (o: Order, now: number) => o.status === 'open' && o.arrivesAt - now > CUTOFF_HOURS * 3600

const DELIVERY_HOURS = [9, 14] // Ghana is on UTC
/** Times an order can move to, each with the chance that the gas finishes first. */
export function slots(o: Order, now: number, leadHours: number, f: Forecast | null, count = 10): { at: number; risk: number | null }[] {
  const earliest = Math.max(o.placedAt + leadHours * 3600, now + CUTOFF_HOURS * 3600)
  const out: { at: number; risk: number | null }[] = []
  for (let day = Math.floor(earliest / DAY_S) * DAY_S; out.length < count; day += DAY_S) {
    for (const h of DELIVERY_HOURS) {
      const at = day + h * 3600
      if (at >= earliest && at !== o.arrivesAt && out.length < count) out.push({ at, risk: f && chanceEmptyWithin(f, (at - f.asOf) / DAY_S) })
    }
  }
  return out
}
