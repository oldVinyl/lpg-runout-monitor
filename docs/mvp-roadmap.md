# MVP roadmap (19 Dec 2026 – 4 Jan 2027)

Away 25–29 Dec. Shops and couriers are unreliable from about 23 Dec to 2 Jan, so **all hardware must be in hand by 21 Dec (22 Dec at the latest)**. Commit and push at the end of every day.

| Day | Focus | Definition of done |
|---|---|---|
| Sat 19 Dec | Buy parts; set up toolchain | All parts in hand; ESP32 prints IP + UTC time; `docker compose up` works and MQTT messages pass between two devices |
| Sun 20 Dec | Build platform; raw readings | Raw counts at ~10 Hz rise consistently with load; platform holds 30 kg without plates touching; rig photo in `docs/` |
| Mon 21 Dec | Calibration (last safe buying day) | Calibration survives reboot; max error ≤ 50 g on ≥ 5 masses; `docs/data/calibration_*.csv` and plot committed |
| Tue 22 Dec | Filtering, stable/event flags, DS18B20 | Filtered std ≤ 20 g at rest; taps filtered; lean flagged as event; 1 kg step settles < 5 s; 4 plots committed |
| Wed 23 Dec | MQTT + buffering on device | JSON every 5 s; broker down 2 min → no `seq` gaps; LWT `offline` works; `tare` via cmd topic works |
| Thu 24 Dec (half) | Backend ingest to Postgres | ~360 rows after 30 min, no duplicates; latest-reading endpoint works; `NOTES.md` handover written |
| 25–29 Dec | **Away** | — |
| Wed 30 Dec | Remaining-gas estimate | Re-check calibration; cylinder endpoints; status within ±50 g on jerrycan demo; unit tests pass |
| Thu 31 Dec | Usage simulator | One command loads 3 simulated cylinders; truth CSVs written; plots saved; same seed → same output |
| Fri 1 Jan | Forecast engine | Constant-rate test gives P50 = 12 ± 0.5 days; P10 ≤ P50 ≤ P90 always; endpoint works |
| Sat 2 Jan | Evaluation + dashboard | `docs/results.md` with MAE and coverage; dashboard shows `rig-01` live and a simulated forecast |
| Sun 3 Jan | Rehearsal + freeze | Cold start on phone hotspot works; backup video saved; slides done; `v0.1-mvp` tagged by 6 pm |
| Mon 4 Jan | Present | — |

**Update, 29 Dec:** the dashboard, usage simulator, forecast and evaluation are done early, in TypeScript, in `dashboard/`. What's left is the physical side: calibration, filtering and MQTT on the ESP32, then the backend.

## If behind, cut in this order

1. React dashboard → Swagger UI + plots
2. Baseline comparison
3. DS18B20 temperature
4. Second and third simulator scenarios

Never cut: calibration accuracy, filtering plots, end-to-end MQTT, remaining gas, forecast with P10–P90.
