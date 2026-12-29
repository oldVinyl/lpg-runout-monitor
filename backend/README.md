# Backend (Spring Boot)

**Not started.** The dashboard currently reads MQTT directly and runs the forecast in the browser. The backend is needed for storing readings, real orders, logins and homes on other networks. It can be built and tested without the rig, using `npm run fake-rig` in [`../dashboard/`](../dashboard/).

Planned: Java 21 / Spring Boot 3 (Spring Web, Data JPA, PostgreSQL Driver, Flyway, Validation, Spring Integration + `spring-integration-mqtt`, Actuator).

Responsibilities:
- Subscribe to `lpg/+/telemetry` and store readings (deduplicated, timestamp from payload)
- Cylinder management and remaining-gas estimate
- Run-out forecast API: `GET /api/cylinders/{id}/forecast?asOf=<ISO-8601>`

- Refill orders, automatic refills, backup collectors and logins (after the MVP)

See [../docs/decisions.md](../docs/decisions.md) for the data model and forecast method. The working version to match, with tests, is `../dashboard/src/engine/`.
