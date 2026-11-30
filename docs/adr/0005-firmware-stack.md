# 0005. Firmware stack

Date: 2026-11-30 · Status: Accepted, board amended by [ADR 0012](0012-sensor-board-xiao-esp32c3.md)

## Decision

- PlatformIO with the Arduino framework on the Seeed XIAO ESP32-C3 (ADR 0012; ESP-IDF APIs used directly
  where Arduino is too limited, e.g. `esp_timer`, NVS).
- BLE: [NimBLE-Arduino](https://github.com/h2zero/NimBLE-Arduino): smaller and faster
  than the Bluedroid stack, reliable notifications with a 247-byte MTU.
- MPU-6050: a small register-level driver in this repo. Off-the-shelf Arduino libraries
  hide exactly what matters here: FIFO, data-ready interrupt, DLPF and sample-rate
  divider.
- Sampling: 1 kHz internal rate with DLPF ~98 Hz and a divider to 200 Hz (configurable),
  FIFO plus data-ready interrupt on a GPIO, timestamps in µs from `esp_timer` taken at
  interrupt time. No `delay()`-based sampling.
- The firmware sends raw samples only; all processing happens on the phone.

## Consequences

The sample clock is the IMU's; time alignment between sensors is done on the phone
using the sync method defined in `docs/ble-protocol.md`.
