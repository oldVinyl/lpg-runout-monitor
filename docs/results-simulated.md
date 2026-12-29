# Evaluation results (simulated)

> Every number here comes from simulated cylinders, where the true answer is known. None of it is a measurement from the real rig.

60 simulated kitchens in each of 3 scenarios, followed from a full cylinder until it runs out. Sensor noise 15 g. Delivery takes 48 h, safety margin 12 h, accepted risk 5%, with gas for 2 times normal cooking until the delivery arrives.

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
| v1 | 63 h | 47% | 3 of 180 |
| v2 | 45 h | 76% | 2 of 180 |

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
| Forecast, covers 1x normal use | 13 | 155 | 12 | 16% |
| Forecast, covers 1.5x normal use | 11 | 157 | 12 | 17% |
| Forecast, covers 1.75x normal use | 8 | 156 | 16 | 19% |
| Forecast, covers 2x normal use | 2 | 153 | 25 | 23% |
| Forecast, covers 2.25x normal use | 1 | 130 | 49 | 27% |
| Forecast, covers 2.5x normal use | 0 | 109 | 71 | 31% |
| First version of the rule, 10% risk only | 19 | 153 | 8 | 14% |

By kitchen, with the settings above:

| Scenario | Ran out | Too early | Gas left at delivery |
|---|---|---|---|
| Household, 6 kg | 1 of 60 | 13 | 22% |
| Household, 12.5 kg | 0 of 60 | 7 | 10% |
| Chop bar, 14.5 kg | 1 of 60 | 5 | 36% |
| All scenarios | 2 of 180 | 25 | 23% |

## When the delivery is late

Orders are placed expecting 48 h, then the delivery takes longer.

| Late by | Ran out, forecast | Ran out, fixed 20% |
|---|---|---|
| 0 h | 2 of 180 | 78 of 180 |
| 12 h | 7 of 180 | 89 of 180 |
| 24 h | 20 of 180 | 108 of 180 |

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
- No rule here reaches zero in every case. A kitchen that suddenly cooks far more than it ever has, or a delivery much later than promised, can still run out.
- Swaps and leaning are simulated as clean jumps. Real ones will be messier.
- Forecast settings were chosen on one set of simulated kitchens and scored here on a different set.

Reproduce with `npm run evaluate` in `dashboard/`.
