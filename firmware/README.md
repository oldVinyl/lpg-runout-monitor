# Firmware (ESP32)

PlatformIO project for the weighing base: HX711 sampling, calibration, filtering, and MQTT publishing.

## Setup

1. Install VS Code + PlatformIO, and the CP2102 or CH340 USB driver for your board.
   - **Windows on ARM (Snapdragon):** set the user environment variable `PLATFORMIO_SYSTEM_TYPE=windows_amd64` so PlatformIO downloads the x64 toolchains, which run under emulation (there are no native ARM64 ones). Restart VS Code afterwards.
   - Use the ARM64 version of the USB driver (Silicon Labs CP210x or WCH CH341SER).
2. Copy `include/secrets.example.h` to `include/secrets.h` and fill it in (git-ignored).
3. Build and flash: `pio run -t upload`, then `pio device monitor`.

## Wiring

| From | To |
|---|---|
| Load cell red / black / white / green | HX711 E+ / E− / A− / A+ (swap A+/A− if readings fall under load) |
| HX711 DT / SCK / VCC / GND | GPIO16 / GPIO4 / 3.3V / GND |
| DS18B20 data | GPIO27, 4.7 kΩ pull-up to 3.3V |

Serial commands (planned): `tare`, `cal <kg>`.
