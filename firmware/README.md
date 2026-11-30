# firmware

PlatformIO firmware for the optional liftTracker sensor: Seeed XIAO ESP32-C3 + MPU-6050
(GY-521 module), powered by a 1S LiPo (ADR 0012). PlatformIO environments:
`seeed_xiao_esp32c3` (the sensor) and `esp32dev` (a 30-pin DevKit for bench tests). It streams raw IMU samples at
200 Hz over a custom BLE GATT service; all processing happens on the phone.

**Status:** not started. The BLE protocol (`docs/ble-protocol.md`) comes first.

Build and flash instructions from Windows will be added together with the code.
