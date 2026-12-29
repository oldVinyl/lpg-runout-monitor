import { evaluate, type EvalOptions } from './evaluate'

self.onmessage = (e: MessageEvent<EvalOptions>) => {
  const o = e.data
  const other = o.method === 'v1' ? 'v2' : 'v1'
  let sent = -1
  const report = (offset: number) => (done: number, total: number) => {
    const p = Math.floor(offset + (50 * done) / total)
    if (p !== sent) self.postMessage({ progress: (sent = p) })
  }
  const result = evaluate(o, report(0))
  self.postMessage({ result }) // show the scores now, and the comparison when it's ready
  self.postMessage({ previous: evaluate({ ...o, method: other }, report(50)) })
}
