/** `npm run evaluate`: scores the engine and writes docs/results-simulated.md. */
import { writeFileSync } from 'node:fs'
import { DEFAULT_EVAL, evaluate } from '../src/engine/evaluate'
import { toMarkdown } from '../src/engine/report'

const file = new URL('../../docs/results-simulated.md', import.meta.url)
const report = toMarkdown(evaluate(DEFAULT_EVAL), evaluate({ ...DEFAULT_EVAL, method: 'v1' }))
writeFileSync(file, report + '\nReproduce with `npm run evaluate` in `dashboard/`.\n')
console.log(report)
