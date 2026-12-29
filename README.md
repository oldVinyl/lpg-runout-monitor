# LPG Run-Out Monitor

Predictive LPG cylinder monitoring and lead-time-aware run-out forecasting for refill management in Ghana.

A weighing base (load cell + HX711 + ESP32) sits under an LPG cylinder, outside the gas system. It sends filtered weight readings over MQTT. From those, the system estimates the remaining gas and forecasts when the cylinder will run out, with a confidence range.

## Dashboard

[**Open the live demo**](https://oldvinyl.github.io/lpg-runout-monitor/) (simulated data, nothing to install)

[![Monitor page: a cylinder drawn as a record, with days of gas left and an order-by date](docs/img/monitor.png)](https://oldvinyl.github.io/lpg-runout-monitor/#/monitor)

The cylinder is drawn as a record. Each groove is a day of cooking, the needle is now, and red is where ordering becomes too late.

- **Story** explains the project, with things to play with
- **Monitor** follows one cylinder, simulated, live or replayed from a CSV
- **Depot** shows who needs a refill first
- **Bench** records calibration and noise tests
- **Evaluation** scores the forecast against a fixed 20% alert
- **Present** is the slide deck, with working demos and speaker notes

To run it locally, which is needed for the real rig:

```bash
cd dashboard
npm install
npm run dev
```

Then open <http://localhost:5173>. See [dashboard/README.md](dashboard/README.md) for connecting the rig.

### Results so far

From 180 simulated cylinders, with a two-day delivery ([full report](docs/results-simulated.md)):

| | Forecast | Fixed 20% alert |
|---|---|---|
| Ran out before delivery | 2 | 78 |
| Ran out when the delivery was a day late | 20 | 108 |
| Delivered more than 4 days early | 25 | 15 |

The forecast's P10 to P90 range held the true run-out 76% of the time, against a target of 80%. Ordering earlier is the price of running out less. Nothing has been measured on the real rig yet.

## MVP scope (due 4 Jan 2027)

- Load-cell rig with calibration and noise filtering
- Readings sent to the backend over MQTT
- Remaining-gas estimate
- Run-out forecast (P10/P50/P90) on simulated usage

Not required for the MVP: swap detection, lead-time ordering, depot view, SMS/USSD. The dashboard demonstrates the first three in simulation and previews the SMS.

## Repository layout

| Folder | Contents | Status |
|---|---|---|
| `dashboard/` | React + TypeScript dashboard, with the filter, forecast, simulator and evaluation in `src/engine/` | Working, on simulated data |
| `firmware/` | ESP32 firmware (C++, Arduino framework, PlatformIO) | Wi-Fi and clock only |
| `backend/` | Spring Boot (Java 21) service: MQTT ingest, PostgreSQL, forecast API | Not started |
| `infra/` | Mosquitto and PostgreSQL via Docker Compose | Working |
| `sim/` | Python simulator, to test the backend and cross-check the dashboard's results | Not started, optional |
| `analysis/` | Python plots for the report | Waiting for rig data |
| `docs/` | Design decisions, roadmap, collected data and results | `data/` is waiting for the rig |

## Quick start (local stack)

```bash
cd infra
docker compose up -d
```

This starts Mosquitto on ports 1883 (MQTT) and 9001 (WebSockets, for the dashboard) and PostgreSQL on port 5432. See [infra/README.md](infra/README.md).

## Docs

- [Design decisions](docs/decisions.md)
- [Simulated results](docs/results-simulated.md)
- [Assumptions, and how to check each one](docs/assumptions.md)
- [Comparison with existing systems, and a reading list](docs/related-work.md)
- [MVP roadmap](docs/mvp-roadmap.md)

## Safety

The device only weighs the cylinder and never touches the gas system. Testing uses empty or dummy cylinders with known weights.
