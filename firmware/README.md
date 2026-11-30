# firmware

PlatformIO firmware for the optional liftTracker sensor: ESP32 DevKit (ESP32-WROOM-32,
30 pins, CP2102 USB-UART) + MPU-6050 (GY-521 module). It streams raw IMU samples at
200 Hz over a custom BLE GATT service; all processing happens on the phone.

**Status:** not started. The BLE protocol (`docs/ble-protocol.md`) comes first.

Build and flash instructions from Windows will be added together with the code.
