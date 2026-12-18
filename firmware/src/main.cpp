// LPG run-out monitor firmware.
// Step 1 (19 Dec): connect to Wi-Fi and sync UTC time over NTP.
// Next: HX711 raw (20 Dec), calibration (21 Dec), filtering (22 Dec),
// MQTT + buffering (23 Dec). See docs/decisions.md.
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiMulti.h>
#include <time.h>

#include "secrets.h"

static WiFiMulti wifiMulti;

static const uint32_t WIFI_TIMEOUT_MS = 10000;
static const uint32_t PRINT_INTERVAL_MS = 5000;

static void connectWifi() {
  Serial.print("Connecting to Wi-Fi");
  while (wifiMulti.run(WIFI_TIMEOUT_MS) != WL_CONNECTED) {
    Serial.print('.');
  }
  Serial.printf("\nConnected to %s, IP %s, RSSI %d dBm\n",
                WiFi.SSID().c_str(), WiFi.localIP().toString().c_str(),
                WiFi.RSSI());
}

static void syncTime() {
  // UTC, no daylight saving (Ghana is UTC+0).
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  Serial.print("Syncing NTP time");
  struct tm now;
  while (!getLocalTime(&now, 1000)) {
    Serial.print('.');
  }
  Serial.println(" done");
}

static void printStatus() {
  struct tm now;
  if (!getLocalTime(&now, 100)) {
    Serial.println("Time not available");
    return;
  }
  char buf[32];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &now);
  Serial.printf("[%s] device=%s ip=%s epoch=%ld\n", buf, DEVICE_ID,
                WiFi.localIP().toString().c_str(), (long)time(nullptr));
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\nlpg-runout-monitor firmware starting");

  WiFi.mode(WIFI_STA);
  wifiMulti.addAP(WIFI_SSID_1, WIFI_PASS_1);
  wifiMulti.addAP(WIFI_SSID_2, WIFI_PASS_2);

  connectWifi();
  syncTime();
}

void loop() {
  static uint32_t lastPrint = 0;

  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Wi-Fi lost, reconnecting");
    connectWifi();
  }

  if (millis() - lastPrint >= PRINT_INTERVAL_MS) {
    lastPrint = millis();
    printStatus();
  }
}
