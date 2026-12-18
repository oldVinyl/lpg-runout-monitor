// LPG run-out monitor firmware: entry point.
// Day plan: Wi-Fi + NTP (19 Dec), HX711 raw (20 Dec), calibration (21 Dec),
// filtering (22 Dec), MQTT + buffering (23 Dec). See docs/decisions.md.
#include <Arduino.h>

void setup() {
  Serial.begin(115200);
  Serial.println("lpg-runout-monitor firmware starting");
}

void loop() {
  delay(1000);
}
