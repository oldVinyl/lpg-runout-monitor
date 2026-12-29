# Assumptions

Everything the system takes for granted, big or small. Each one says where it lives and how sure we are.

- **Sourced**: a published source supports it. Links are at the bottom.
- **Tested**: checked in simulation only.
- **Guess**: chosen by judgement. Check it, or be ready to say so.

Check these six first, because results depend on them most:

1. The simulated home cooks more than a typical one (row 1).
2. Delivery takes 48 hours (row 26).
3. The next few weeks look like the last few (row 18).
4. The TW stamp is right, and the household enters it after every swap (row 11).
5. The regulator hose doesn't pull on the scale (row 34).
6. Load-cell drift is as small as simulated (row 9).

## How people cook

Code: `dashboard/src/engine/usage.ts`

| # | Assumption | Value | Status | How to check |
|---|---|---|---|---|
| 1 | Average home use | About 0.41 kg a day, 150 kg a year | **Too high for a typical home.** In Obuasi the median was 23.2 kg per person a year, so about 0.25 kg a day for four people, and 0.39 at the upper quartile [1] | Weigh the test home's cylinder on two dates, a week or more apart |
| 2 | Home meals | Breakfast 60% of days, 15 to 25 min. Lunch 50%, 30 to 60 min. Supper 95%, 40 to 90 min | Guess | Ask the test home, or read it off the scale |
| 3 | Meal times | Around 06:30, 12:30 and 18:30 | Guess. Affects only the charts, because the forecast uses daily totals | Same |
| 4 | Burn rate | 0.18 to 0.25 kg an hour, one burner | Calculated: 2.3 to 3.2 kW at 46 MJ/kg [2] | Weigh before and after an hour of cooking |
| 5 | Chop bar | One burner, 6 to 10 hours a day, every day | Guess. Many have several burners and close on Sundays | Ask two or three |
| 6 | Weekends | 1.4 times a weekday | Guess | Compare after three weeks of real data |
| 7 | Big days (parties, funerals) | 5% of days, at 2.5 times normal | Guess | Same |
| 8 | Nothing else changes: no holidays, travel, visitors staying for weeks, rising prices or switching to charcoal | Not modelled | **Known gap.** 60% of LPG homes in one study also used other fuels [1] | Ask what else they cook on |

## The scale

Code: `dashboard/src/engine/signal.ts`, `estimate.ts`

| # | Assumption | Value | Status | How to check |
|---|---|---|---|---|
| 9 | Sensor noise and drift | 15 g of noise, 2 g a day of drift | Guess. Temperature and creep may be worse | Bench page, and leave a fixed weight on for 48 hours |
| 10 | Temperature doesn't change the reading | Not corrected | Guess. The HX711 itself drifts little (±5 ppm/°C) [3]. The load cell drifts more | Log weight against the DS18B20 for a day |
| 11 | Gas = scale reading − TW | TW is correct, was typed in correctly, and is updated at each swap | Standard practice, but stamps can be wrong or worn off | Weigh an empty cylinder of known TW |
| 12 | Calibration is a straight line | Two points: zero and one known mass | Usual for load cells | Five masses, within 50 g |
| 13 | The filter | Median of 11, then a moving average with α = 0.1, at 10 readings a second | Tested | Bench page |
| 14 | HX711 speed | 10 readings a second | Sourced [3], with the RATE pin low | Count samples |
| 15 | "Stable" | Spread under 20 g for 2 seconds | Tested | Bench page |
| 16 | Not cooking | A change over 0.5 kg in 3 seconds, or between two accepted readings | Safe for a home burner. After a gap in readings, a fall of up to 1 kg an hour is counted as cooking | Cut the power during cooking |
| 17 | A swap | The new weight holds for 3 readings and 30 seconds. A lean shorter than that is ignored | Tested. Someone leaving a pot on the cylinder would look like a refill | Try it on the rig |

Also assumed: the cylinder stands alone on the platform, on a level floor. Below half the empty weight means it was taken off. More than 300 g below the empty weight means it isn't there.

## The forecast

Code: `dashboard/src/engine/forecast.ts`

| # | Assumption | Value | Status | How to check |
|---|---|---|---|---|
| 18 | The near future is like the recent past | Weights fade slowly, about 19 days' worth | The basis of the whole method | Pilot |
| 19 | Days are independent | A busy day says nothing about the next | Simplification. Weekends come in pairs, so this isn't quite true | Pilot data |
| 20 | Weekends aren't treated specially | They count as surprises | Simplification. Needs more weeks of data to do better | Later version |
| 21 | Gas burns evenly within a day | Straight line | Simplification. Costs a few hours at most | None needed |
| 22 | "Empty" | 0.2 kg left | Guess. The flame weakens first | Run one cylinder out and weigh it |
| 23 | Three days are enough for a normal forecast | Fewer is marked low confidence, with a wide range | Guess | Evaluation page |
| 24 | Every kitchen could have ±50% days | Three typical surprises are always mixed in | Tuned on development kitchens | Pilot |
| 25 | 1,000 futures are enough | A different random seed moves the dates by 1 to 5 hours. The app always uses the same one | Tested | None needed |

Also assumed: a day runs midnight to midnight UTC, which is Ghana time. A day with fewer than four readings is skipped. Daily use never goes below zero, and the drawn rate never falls below 10% of normal. No forecast goes past 365 days.

## Ordering and delivery

Code: `dashboard/src/engine/forecast.ts`, `dashboard/src/data/view.ts`

| # | Assumption | Value | Status | How to check |
|---|---|---|---|---|
| 26 | Delivery time | 48 hours, the same every time | **Guess. No source found.** | Ask two depots |
| 27 | Safety margin | 12 hours | Guess | Set it from how late real deliveries are |
| 28 | Accepted risk | 5% | Choice | Ask your supervisor |
| 29 | Heavy cooking to plan for | 2 times normal for the whole wait | Tuned on development kitchens, scored on others | Pilot |
| 30 | A silent scale | Normal cooking has carried on | Reasonable | None needed |
| 31 | "Too early" | More than 4 days before the gas would finish | Choice. Affects only the scoring | Ask a depot what early costs them |
| 32 | Deliveries always happen, any hour, any day, with stock | No closed days or shortages | **Known gap** | Ask two depots |
| 33 | A delivery is always a full cylinder of the same size and empty weight | Simulation only | **Often false.** Under Ghana's cylinder recirculation model you get a different cylinder each time [4], so the TW changes | The dashboard asks for the TW again after each swap. Refilling your own cylinder keeps the same TW |

Also assumed: the customer has agreed to automatic orders and can pay, and the backup collector answers the phone, can be trusted with the cylinder and has agreed to it. One order at a time. Orders can be moved or cancelled until 6 hours before delivery (a guess, ask a depot). Rescheduled deliveries come at 9:00 or 14:00 (also a guess).

## The rig and the network

| # | Assumption | Value | Status | How to check |
|---|---|---|---|---|
| 34 | Nothing else pushes on the scale | The hose hangs loose | **Guess, and likely the biggest real-world error** | Move the hose and watch the weight |
| 35 | The load cell is big enough | 50 kg cell. A full 14.5 kg cylinder weighs about 30 kg | Safe on paper | Never drop the cylinder on it |
| 36 | There is mains power and 2.4 GHz Wi-Fi | Both | **Not true everywhere.** SMS and battery versions are later work | Ask the test home |
| 37 | Outages | The scale keeps 500 readings: 8.3 hours at one a minute. A power cut loses them all | Simulated, firmware not written | Pull the plug |
| 38 | The clock is right | Set over the internet at start-up | Works on the board | None needed |
| 39 | Every message has a rising number, so repeats and gaps can be spotted | Yes | Tested | None needed |
| 40 | The network is private | The broker has no password. Fine on a laptop, **not safe on the internet** | Known gap | Add logins and TLS before a remote home |

## The evaluation

- 60 kitchens in each of 3 types, from one simulator with fixed random seeds. All start full.
- Settings were chosen on one set of kitchens and scored on another. Both sets come from the same simulator, so **they share its mistakes**.
- The rule is checked every 3 hours. Late deliveries of 12 and 24 hours are tested, but not random lateness.
- Cylinder sizes of 6, 12.5 and 14.5 kg are sold in Ghana. The empty weights used (about 8, 14 and 15.6 kg) are guesses. One seller lists 13 kg for a 12.5 kg cylinder [5].
- The twelve customers on the Depot page are invented. The areas are real parts of Accra.
- The Story page says most people find out when the flame dies. That's common experience. No survey was found, so don't quote a number.

## Sources

1. Peri-urban LPG use in Cameroon, Ghana and Kenya, *Nature Energy*, 2021. [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC8580155)
2. Heat content of LPG, 46.1 MJ/kg. [Wikipedia, Liquefied petroleum gas](https://en.wikipedia.org/wiki/Liquefied_petroleum_gas). Find a textbook to cite instead.
3. [HX711 datasheet](https://e2e.ti.com/cfs-file/__key/communityserver-discussions-components-files/73/HX711.pdf)
4. [NPA set to fully roll out the Cylinder Recirculation Model in 2026](https://citinewsroom.com/2026/02/npa-set-to-fully-roll-out-cylinder-recirculation-model-in-2026/), Citi Newsroom
5. [Gas cylinder listing](https://cetechbpa.com/gh/buy/gas-cylinder/), a Ghanaian retailer
