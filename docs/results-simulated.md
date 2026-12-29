# Evaluation results (simulated)

> Every number here comes from simulated cylinders, where the true answer is known. None of it is a measurement from the real rig.

60 simulated kitchens in each of 3 scenarios, followed from a full cylinder until it runs out. Sensor noise 15 g. Delivery takes 48 h, safety margin 12 h, accepted risk 10%.

## Forecast accuracy

| Scenario | Forecasts | Mean error of P50 | Bias | P10 to P90 coverage (target 80%) | Weight error |
|---|---|---|---|---|---|
| Household, 6 kg | 705 | 37 h | +5 h | 73% | 18.6 g |
| Household, 12.5 kg | 1650 | 54 h | +17 h | 78% | 33.9 g |
| Chop bar, 14.5 kg | 279 | 12 h | +4 h | 78% | 22.5 g |
| All scenarios | 2634 | 45 h | +13 h | 76% | 28.0 g |

| Time to run-out | Mean error | Forecasts |
|---|---|---|
| Under 2 days | 10 h | 360 |
| 2 to 5 days | 21 h | 512 |
| 5 to 10 days | 37 h | 591 |
| 10 to 20 days | 53 h | 721 |
| Over 20 days | 98 h | 450 |

## Original forecast method against the current one

| Method | Mean error | Coverage | Ran out before delivery |
|---|---|---|---|
| v1 | 63 h | 47% | 28 of 180 |
| v2 | 45 h | 76% | 23 of 180 |

## Against a fixed threshold

"Too early" means the delivery arrived more than 4 days before the gas would have run out.

| Rule | Ran out | On time | Too early | Gas left at delivery |
|---|---|---|---|---|
| Fixed 10% | 137 | 43 | 0 | 4% |
| Fixed 15% | 100 | 80 | 0 | 7% |
| Fixed 20% | 78 | 87 | 15 | 10% |
| Fixed 30% | 27 | 91 | 62 | 16% |
| Fixed 40% | 4 | 97 | 79 | 23% |
| Fixed 50% | 2 | 77 | 101 | 33% |
| Fixed 60% | 1 | 64 | 115 | 43% |
| Forecast, 40% risk | 65 | 115 | 0 | 8% |
| Forecast, 30% risk | 46 | 134 | 0 | 9% |
| Forecast, 20% risk | 34 | 142 | 4 | 12% |
| Forecast, 10% risk | 23 | 149 | 8 | 14% |
| Forecast, 5% risk | 14 | 154 | 12 | 16% |
| Forecast, 2% risk | 9 | 158 | 13 | 18% |

## Signal and events

| Check | Result | Target |
|---|---|---|
| Noise at rest, raw to filtered | 15.1 g to 3.5 g | 20 g or less |
| Largest shift caused by a tap | 11.5 g | 50 g or less |
| Time to settle after adding 1 kg | 4.3 s | under 5 s |
| Leaning rejected | 3200 of 3200 | all |
| Normal readings wrongly rejected | 0 of 906,742 | 0 |
| Swaps detected | 180 of 180 (0 false) | all |

## Limits of this evidence

- The simulator and the forecast were written for the same project, so these scores show the method works on this kind of usage, not on real homes.
- Swaps and leaning are simulated as clean jumps. Real ones will be messier.
- Forecast settings were chosen on one set of simulated kitchens and scored here on a different set.

Reproduce with `npm run evaluate` in `dashboard/`.
