# Local infrastructure

Mosquitto (MQTT broker) and PostgreSQL for development. Requires Docker Desktop (WSL2 on Windows).

```bash
docker compose up -d      # start
docker compose ps         # check
docker compose down       # stop (data in ./data is kept)
```

| Service | Port | Credentials |
|---|---|---|
| Mosquitto, for the ESP32 | 1883 | anonymous (dev only) |
| Mosquitto WebSockets, for the dashboard | 9001, this computer only | anonymous (dev only) |
| PostgreSQL | 5432 | db `lpg`, user `lpg`, password `lpg_dev_password` (dev only) |

## Checks

```bash
docker exec -it lpg-mosquitto mosquitto_sub -t 'lpg/#' -v
docker exec -it lpg-mosquitto mosquitto_pub -t lpg/test -m hello
```

The ESP32 must reach the laptop on port 1883: allow inbound TCP 1883 in Windows Firewall, and put both on the same network (home Wi-Fi or phone hotspot).
