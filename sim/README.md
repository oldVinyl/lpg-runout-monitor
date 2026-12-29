# Simulator and evaluation (Python)

**Not started, and optional.** The simulator and evaluation were built in TypeScript instead, so they can run live in the dashboard:

- Usage simulator: [`../dashboard/src/engine/usage.ts`](../dashboard/src/engine/usage.ts)
- Evaluation: [`../dashboard/src/engine/evaluate.ts`](../dashboard/src/engine/evaluate.ts), with results in [`../docs/results-simulated.md`](../docs/results-simulated.md)
- Pretend scales over MQTT: `npm run fake-rig` in [`../dashboard/`](../dashboard/)

A Python version is still useful for one thing: an independent check. Two separate implementations that agree are stronger evidence than one. Planned files:

- `simulate.py`: generates cylinder usage and publishes it over MQTT as virtual devices
- `evaluate.py`: replays forecasts through the backend's `asOf` parameter and scores them
