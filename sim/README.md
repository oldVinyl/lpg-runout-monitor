# Simulator and evaluation (Python)

- `simulate.py`: generates realistic cylinder usage (household / chop bar profiles, weekends, events, noise, lean spikes) and publishes it over MQTT as virtual devices (`sim-01`, ...). Writes ground truth to `out/<device>_truth.csv`.
- `evaluate.py`: replays forecasts day by day via the backend's `asOf` parameter and reports MAE of P50 and P10–P90 coverage.

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```
