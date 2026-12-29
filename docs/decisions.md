# Design decisions (MVP)

Fixed up front so implementation doesn't stall on choices. Change them here first if they change.

## Stack

- **Device:** ESP32 DevKit V1 (ESP32-WROOM-32) + HX711 + 50 kg straight-bar load cell; optional DS18B20.
- **Broker:** Mosquitto 2 (Docker, local).
- **Database:** PostgreSQL 16 (Docker, local).
- **Backend:** Spring Boot 3, Java 21, Spring Integration MQTT, Flyway.
- **Forecasting:** implemented in Java inside the backend. Python is used only for simulation, analysis and evaluation.
- **Dashboard:** React + TypeScript (Vite).
- **Deployment:** everything on the laptop for the MVP. No cloud.

### Dev machine (Windows 11 on ARM64)

| Tool | Version | Note |
|---|---|---|
| JDK | Liberica 25 | Backend targets Java 21 (`release 21`), builds fine on 25 |
| Python | 3.13 | |
| Node | 22 LTS | |
| PlatformIO | Core 6.2, `espressif32 @ ^6.9.0` | needs `PLATFORMIO_SYSTEM_TYPE=windows_amd64` |
| Docker Desktop | 4.91 | WSL2 backend |

## Device

| Item | Value |
|---|---|
| Device IDs | `rig-01` (real rig), `sim-01`, `sim-02`, ... (simulated) |
| HX711 pins | DT → GPIO16, SCK → GPIO4, VCC → 3.3V |
| DS18B20 | data → GPIO27, 4.7 kΩ pull-up to 3.3V |
| Sampling | HX711 at 10 Hz |
| Publish interval | 5 s (demo), 60 s (normal) |
| Calibration storage | ESP32 NVS via `Preferences` (offset, scale) |
| Time | NTP, epoch seconds UTC (Ghana is UTC+0, no DST) |
| Wi-Fi | `WiFiMulti` with home Wi-Fi and phone hotspot (2.4 GHz only) |

### Firmware libraries

- `bogde/HX711`
- `256dpi/MQTT` (arduino-mqtt): supports QoS 1 publish, unlike PubSubClient
- `bblanchon/ArduinoJson@^7`
- `paulstoffregen/OneWire`, `milesburton/DallasTemperature`

### Filtering

1. Median of the last 11 samples.
2. EMA on the median, α = 0.1.
3. `stable` = std dev of the last 20 medians < 20 g.
4. `event` flag when the reading changes by more than 0.5 kg within 3 s (lean, knock, swap), not counted as consumption.

### Buffering

RAM ring buffer of 500 messages; a message is dropped from the buffer only after a successful publish. When it's full, the oldest goes first. A power cut loses the buffer.

## MQTT

| Topic | Direction | QoS | Notes |
|---|---|---|---|
| `lpg/{deviceId}/telemetry` | device → backend | 1 | readings |
| `lpg/{deviceId}/status` | device → backend | 1 | retained; LWT `offline`, `online` on connect |
| `lpg/{deviceId}/cmd` | backend → device | 1 | `tare`, `cal:<kg>` |

Telemetry payload:

```json
{"deviceId":"rig-01","ts":1767225600,"seq":123,"raw":845123,"grossKg":21.432,"filteredKg":21.418,"stable":true,"event":false,"tempC":28.4,"sim":false}
```

The backend uses `ts` from the payload, never the time the message arrives (the simulator backfills historical timestamps).

The browser dashboard reads the same topics over MQTT WebSockets (port 9001), and sends `tare` and `cal:<kg>` itself.

## Backend data model

- `device`
- `cylinder` (id, device_id, label, capacity_kg, tare_kg, installed_at, active)
- `reading` (device_id, ts, seq, raw, gross_kg, filtered_kg, stable, temp_c, is_sim), UNIQUE(device_id, seq, ts)
- `forecast` (cylinder_id, created_at, as_of, remaining_kg, rate_kg_per_day, runout_p10, runout_p50, runout_p90, low_confidence, method)

## Remaining gas

`remainingKg = filteredKg − cylinder.tareKg`, clamped to [0, capacityKg]. Only `stable` readings are used, unless the scale is so noisy that fewer than half are. The tare weight is the TW stamped on the cylinder collar. Run-out = remaining ≤ 0.2 kg.

## Forecast

1. Daily consumption series: the fall between the median level at the start and end of each UTC day, split at swaps. `event` readings are ignored. After a gap in readings, a fall of up to 1 kg an hour counts as cooking.
   Changed 29 Dec: this used to be the sum of every drop, but sensor noise falls as often as it rises, so 15 g of noise invented kilograms of use per day.
2. Expected daily rate: a running average that forgets slowly (weight `max(0.1, 1/n)`).
3. Surprises: each day's use minus what was expected the day before, centred on zero, plus three "typical kitchen" surprises (-50%, 0, +50% of the rate).
4. Bootstrap 1,000 futures. Each draws its own rate (uncertain because it was learned from a few days), then a surprise per day, with no negative days. Run-out = first moment cumulative use reaches the usable gas.
5. Report P10/P50/P90 run-out timestamps.
6. Fewer than 3 days of data → mean rate, wide interval, `lowConfidence: true`.

This is method **v2**. The original **v1** (exponential smoothing with α = 0.3, one shared rate) covered the true run-out only about half the time instead of 80%. The comparison is in [results-simulated.md](results-simulated.md).

Reference implementation with tests: `dashboard/src/engine/` (`signal.ts` for the filter, `estimate.ts`, `forecast.ts`). The Java backend should reproduce it.

**Ordering rule:** the wait is the lead time plus a safety margin (defaults 48 h and 12 h). Order as soon as either is true:

1. P(run-out during the wait) ≥ 5%.
2. The usable gas would no longer last the wait at 2 times this kitchen's normal use.

Changed 29 Dec: the first rule was check 1 alone, at 10%. It let 19 of 180 simulated cylinders run out, because a forecast built from a few weeks of cooking hasn't seen the busiest days yet. The factor of 2 was picked on separate development kitchens, then scored once on the published ones: 2 of 180.

- Empty cylinder: order. Too new to forecast: order at 20%. No cylinder on the scale: don't order.
- Silent scale: keep counting down at normal use from the last reading.
- One order at a time, and no new one until the scale has read the last delivery.
- Automatic orders need a backup collector's name and phone number.
- Orders can be moved or cancelled until 6 hours before delivery. Each later time shows the risk of running out first.
- Cancelling an automatic order pauses automatic refills until the next refill. Otherwise the next check would order again.

These are simulated in the dashboard. Real ones need the backend. Backup collectors are other people's personal data, so ask their permission, show the number only to the depot delivering, and delete it when it's no longer needed.

API: `GET /api/cylinders/{id}/forecast?asOf=<ISO-8601>` uses only data up to `asOf`.

## Evaluation (MVP)

- Calibration: max abs error ≤ 50 g on ≥ 5 reference masses.
- Noise: filtered std dev ≤ 20 g over 10 min at rest.
- Forecast: MAE of P50 (hours) and P10–P90 coverage (target ≈ 80%) on simulated cylinders.
- Baseline (if time): fixed 20% threshold, warning hours vs. a 48 h delivery lead time.
