/** The forecast, done slowly enough to watch: play one possible future at a time and see where they end. */
import { useState } from 'react'
import { futures } from '../engine/forecast'
import { quantile } from '../engine/stats'
import { DAY_S } from '../engine/usage'
import type { CylinderView } from '../data/view'
import { Chart, timeTicks } from './Chart'
import { days, kg, shortDate } from './format'

const DRAWN = 90 // beyond this the lines are a solid block anyway

export function Futures({ v, height }: { v: CylinderView; height?: number }) {
  // Frozen when first shown, so the simulated clock can run on without moving the lines.
  const [fixed] = useState(() => ({ now: v.now, gas: v.remainingKg, player: futures(v.remainingKg, v.daily.map((d) => d.kg), 'v2', Date.now() % 1e6), p90: v.f?.p90 ?? 14 }))
  const [ends, setEnds] = useState<number[]>([])
  const [paths, setPaths] = useState<[number, number][][]>([])
  const { player, now } = fixed
  if (!player) return <p className="empty">The forecast needs at least one full day of cooking.</p>
  const play = (n: number) => {
    const played = Array.from({ length: n }, () => { const trace: [number, number][] = []; return { end: player.play(trace), trace } })
    setEnds([...ends, ...played.map((p) => p.end)])
    setPaths([...paths, ...played.map((p) => p.trace)].slice(-DRAWN))
  }
  const at = (d: number) => now + d * DAY_S
  const sorted = [...ends].sort((a, b) => a - b)
  const x: [number, number] = [now, at(fixed.p90 * 1.25)]
  const many = ends.length >= 20
  const [early, middle, late] = [0.1, 0.5, 0.9].map((q) => (many ? quantile(sorted, q) : 0))
  return (
    <div className="futures">
      <Chart height={height ?? 270} x={x} y={[0, Math.max(1, fixed.gas)]} legend={false}
        series={paths.map((p, i) => ({ name: `Future ${ends.length - paths.length + i + 1}`, points: p.map(([d, g]) => [at(d), g] as [number, number]), tone: i === paths.length - 1 ? 'ink' : 'blue', faint: i < paths.length - 1, hideFromTip: true }))}
        marks={many ? [{ x: at(early), label: '1 in 10', side: 'end' }, { x: at(middle), label: 'Half' }, { x: at(late), label: '9 in 10', side: 'start' }] : []}
        xTicks={timeTicks(x, 7)} fmtX={shortDate} fmtY={(y) => `${+y.toFixed(1)}`} xLabel="Gas left in kg, if that future came true" empty="Press Play one to act out the first future."
        summary={`${ends.length} simulated futures of the gas running down${many ? `. Half are empty within ${days(middle)}` : ''}`} />
      <div className="row"><button className="primary" onClick={() => play(1)}>Play one</button><button onClick={() => play(25)}>Play 25</button><button onClick={() => play(1000)}>Play 1,000</button>{ends.length > 0 && <button className="quiet" onClick={() => { setEnds([]); setPaths([]) }}>Clear</button>}</div>
      <p className="futuresay" role="status">{!ends.length ? `Starts with the ${kg(fixed.gas)} in this cylinder now.`
        : !many ? `${ends.length} played. The last one ran out after ${days(ends.at(-1)!)}. Another will end on a different day.`
        : <><b>{ends.length.toLocaleString('en-GB')} played. Half were empty by {shortDate(at(middle))}, so that’s the best guess.</b> Leave out the earliest and latest tenth, and the range is {shortDate(at(early))} to {shortDate(at(late))}.</>}</p>
    </div>
  )
}
