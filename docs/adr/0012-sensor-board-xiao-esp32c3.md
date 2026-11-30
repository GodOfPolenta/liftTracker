# 0012. Sensor board: Seeed XIAO ESP32-C3 with a 1S LiPo

Date: 2026-11-30 · Status: Accepted · Amends [ADR 0005](0005-firmware-stack.md)

## Context

The first plan used a 30-pin ESP32 DevKit powered by a USB power bank. The DevKit is
large, has an always-on power LED and a USB-UART chip that waste battery, and has no
battery charger. The sensor is strapped to a bar or a dumbbell, so size and weight
matter.

## Decision

- Board: **Seeed Studio XIAO ESP32-C3** (21 × 17.5 mm, RISC-V single core, BLE 5,
  native USB-C, built-in single-cell LiPo charger, external FPC antenna).
- Battery: one **1S LiPo, 500 mAh, with protection**, on the XIAO's battery pads through
  a slide switch.
- IMU: unchanged, MPU-6050 on a GY-521 breakout.
- PlatformIO environment `seeed_xiao_esp32c3`, Arduino framework, NimBLE-Arduino.
- A 30-pin ESP32 DevKit stays usable for bench tests (a second PlatformIO environment
  with its own pin map).

## Consequences

- Wiring, pin map and reference dimensions in `hardware/README.md` follow the XIAO.
- The XIAO has no user LED: status feedback needs an external LED (optional, see the
  hardware README and `ble-protocol.md`).
- Charging happens through the XIAO's USB-C port with the switch on.
- v2 can still move to a better IMU (see the hardware README) without changing board.
