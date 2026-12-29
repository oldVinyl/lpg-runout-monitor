const dtf = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o }) // Ghana is on UTC all year
const D = dtf({ weekday: 'short', day: 'numeric', month: 'short' })
const DT = dtf({ weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const T = dtf({ hour: '2-digit', minute: '2-digit' })
const TS = dtf({ hour: '2-digit', minute: '2-digit', second: '2-digit' })
const S = dtf({ day: 'numeric', month: 'short' })

export const date = (sec: number) => D.format(sec * 1000)
export const dateTime = (sec: number) => DT.format(sec * 1000)
export const time = (sec: number) => T.format(sec * 1000)
export const timeS = (sec: number) => TS.format(sec * 1000)
export const shortDate = (sec: number) => S.format(sec * 1000)
export const kg = (x: number, d = 1) => `${x.toFixed(d)} kg`
export const grams = (x: number, d = 0) => `${(x * 1000).toFixed(d)} g`
export const pct = (x: number) => `${Math.round(x * 100)}%`

export function days(d: number): string {
  if (d < 1 / 24) return 'under an hour'
  if (d < 2) return `${Math.round(d * 24)} hour${Math.round(d * 24) === 1 ? '' : 's'}`
  return `${d < 10 ? (Math.round(d * 2) / 2).toString().replace('.5', '½') : Math.round(d)} days`
}

export function ago(sec: number): string {
  if (sec < 5) return 'just now'
  if (sec < 90) return `${Math.round(sec)} s ago`
  if (sec < 5400) return `${Math.round(sec / 60)} min ago`
  if (sec < 172800) return `${Math.round(sec / 3600)} h ago`
  return `${Math.round(sec / 86400)} days ago`
}
