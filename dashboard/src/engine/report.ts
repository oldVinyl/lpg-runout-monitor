/** Writes an evaluation as Markdown, for docs/ and for the dashboard's export button. */
import type { EvalResult } from './evaluate'

const pct = (x: number) => `${Math.round(x * 100)}%`
const g = (kg: number) => `${(kg * 1000).toFixed(1)} g`

export function toMarkdown(r: EvalResult, previous?: EvalResult): string {
  const o = r.options
  const rows = [...r.scenarios, r.overall]
  const lines = [
    '# Evaluation results (simulated)',
    '',
    '> Every number here comes from simulated cylinders, where the true answer is known. None of it is a measurement from the real rig.',
    '',
    `${o.seeds} simulated kitchens in each of ${r.scenarios.length} scenarios, followed from a full cylinder until it runs out. ` +
      `Sensor noise ${o.noiseKg * 1000} g. Delivery takes ${o.policy.leadHours} h, safety margin ${o.policy.marginHours} h, accepted risk ${pct(o.policy.alpha)}.`,
    '',
    '## Forecast accuracy',
    '',
    '| Scenario | Forecasts | Mean error of P50 | Bias | P10 to P90 coverage (target 80%) | Weight error |',
    '|---|---|---|---|---|---|',
    ...rows.map((s) => `| ${s.name} | ${s.forecasts} | ${s.maeHours.toFixed(0)} h | ${s.biasHours >= 0 ? '+' : ''}${s.biasHours.toFixed(0)} h | ${pct(s.coverage)} | ${g(s.weightMaeKg)} |`),
    '',
    '| Time to run-out | Mean error | Forecasts |',
    '|---|---|---|',
    ...r.byHorizon.map((b) => `| ${b.label} | ${b.n ? `${b.maeHours.toFixed(0)} h` : 'n/a'} | ${b.n} |`),
    '',
  ]
  if (previous) {
    lines.push(
      '## Original forecast method against the current one',
      '',
      '| Method | Mean error | Coverage | Ran out before delivery |',
      '|---|---|---|---|',
      ...[previous, r].map((x) => `| ${x.options.method} | ${x.overall.maeHours.toFixed(0)} h | ${pct(x.overall.coverage)} | ${x.overall.smart.ranOut} of ${x.overall.smart.runs} |`),
      '',
    )
  }
  lines.push(
    '## Against a fixed threshold',
    '',
    `"Too early" means the delivery arrived more than ${o.earlyDays} days before the gas would have run out.`,
    '',
    '| Rule | Ran out | On time | Too early | Gas left at delivery |',
    '|---|---|---|---|---|',
    ...r.sweep.fixed.map((s) => `| Fixed ${s.setting}% | ${s.ranOut} | ${s.onTime} | ${s.early} | ${s.gasLeftPct.toFixed(0)}% |`),
    ...r.sweep.smart.map((s) => `| Forecast, ${pct(s.setting)} risk | ${s.ranOut} | ${s.onTime} | ${s.early} | ${s.gasLeftPct.toFixed(0)}% |`),
    '',
    '## Signal and events',
    '',
    '| Check | Result | Target |',
    '|---|---|---|',
    `| Noise at rest, raw to filtered | ${g(r.signal.rawStdKg)} to ${g(r.signal.filteredStdKg)} | 20 g or less |`,
    `| Largest shift caused by a tap | ${g(r.signal.tapShiftKg)} | 50 g or less |`,
    `| Time to settle after adding 1 kg | ${r.signal.settleS.toFixed(1)} s | under 5 s |`,
    `| Leaning rejected | ${r.events.caught} of ${r.events.leans} | all |`,
    `| Normal readings wrongly rejected | ${r.events.falseAlarms} of ${r.events.readings.toLocaleString('en-GB')} | 0 |`,
    `| Swaps detected | ${r.events.swapsCaught} of ${r.events.swaps} (${r.events.swapFalse} false) | all |`,
    '',
    '## Limits of this evidence',
    '',
    '- The simulator and the forecast were written for the same project, so these scores show the method works on this kind of usage, not on real homes.',
    '- Swaps and leaning are simulated as clean jumps. Real ones will be messier.',
    '- Forecast settings were chosen on one set of simulated kitchens and scored here on a different set.',
    '',
  )
  return lines.join('\n')
}
