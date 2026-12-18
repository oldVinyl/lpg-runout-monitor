// Copy to secrets.h (git-ignored) and fill in your values.
#pragma once

// Primary network (home Wi-Fi, 2.4 GHz)
#define WIFI_SSID_1 "your-home-ssid"
#define WIFI_PASS_1 "your-home-password"

// Fallback network (phone hotspot, used for the demo)
#define WIFI_SSID_2 "your-hotspot-ssid"
#define WIFI_PASS_2 "your-hotspot-password"

// Laptop running Mosquitto (check with `ipconfig`)
#define MQTT_HOST "192.168.1.100"
#define MQTT_PORT 1883

#define DEVICE_ID "rig-01"
