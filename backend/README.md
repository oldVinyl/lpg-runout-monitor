# Backend (Spring Boot)

Java 21 / Spring Boot 3 service. Generated on 24 Dec (Spring Web, Data JPA, PostgreSQL Driver, Flyway, Validation, Spring Integration + `spring-integration-mqtt`, Actuator).

Responsibilities:
- Subscribe to `lpg/+/telemetry` and store readings (deduplicated, timestamp from payload)
- Cylinder management and remaining-gas estimate
- Run-out forecast API: `GET /api/cylinders/{id}/forecast?asOf=<ISO-8601>`

See [../docs/decisions.md](../docs/decisions.md) for the data model and forecast method.
