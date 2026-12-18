# LPG Run-Out Monitor

Predictive LPG cylinder monitoring and lead-time-aware run-out forecasting for refill management in Ghana.

A weighing base (load cell + HX711 + ESP32) sits under an LPG cylinder, outside the gas system. It sends filtered weight readings over MQTT to a backend, which estimates the remaining gas and forecasts when the cylinder will run out, with a confidence range.

## MVP scope (due 4 Jan 2027)

- Load-cell rig with calibration and noise filtering
- Readings sent to the backend over MQTT
- Remaining-gas estimate
- Run-out forecast (P10/P50/P90) on simulated usage

Out of scope for the MVP: swap/anomaly detection, lead-time refill trigger, depot view, SMS/USSD, cloud deployment.

## Repository layout

| Folder | Contents |
|---|---|
| `firmware/` | ESP32 firmware (C++, Arduino framework, PlatformIO) |
| `backend/` | Spring Boot (Java 21) service: MQTT ingest, PostgreSQL, remaining gas, forecast API |
| `sim/` | Python usage simulator and forecast evaluation |
| `analysis/` | Python scripts and plots (calibration, noise, forecast results) |
| `dashboard/` | React + TypeScript web dashboard (Vite) |
| `infra/` | Local stack: Mosquitto and PostgreSQL via Docker Compose |
| `docs/` | Design decisions, roadmap, collected data and results |

## Quick start (local stack)

```bash
cd infra
docker compose up -d
```

This starts Mosquitto on port 1883 and PostgreSQL on port 5432. See [infra/README.md](infra/README.md).

## Docs

- [Design decisions](docs/decisions.md)
- [MVP roadmap](docs/mvp-roadmap.md)

## Safety

The device only weighs the cylinder and never touches the gas system. Testing uses empty or dummy cylinders with known weights.
