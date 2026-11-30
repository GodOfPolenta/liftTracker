# hardware

Wiring, bill of materials, power options and reference dimensions for the optional
liftTracker sensor, version 1. The parametric 3D-printable case (build123d) will live
in `case/`.

Hardware design files in this folder are licensed under the
[CERN Open Hardware Licence v2 – Strongly Reciprocal](LICENSE) (CERN-OHL-S-2.0).

**Status:** wiring and bill of materials defined; case not started.

## Sensor v1 at a glance

| Part | Choice |
| --- | --- |
| Microcontroller | ESP32 DevKit, 30 pins, ESP32-WROOM-32 module, CP2102 USB-UART |
| IMU | MPU-6050 on a GY-521 breakout (3-axis accelerometer + 3-axis gyroscope) |
| Power | 2S Li-ion pack (7.4 V nominal, 8.4 V full) into the DevKit's VIN pin; USB power bank as an alternative |
| Status LED | The DevKit's on-board LED on GPIO2 |
| Units built | Two identical sensors, same firmware |

## Wiring

| GY-521 pin | ESP32 DevKit pin | Notes |
| --- | --- | --- |
| VCC | 3V3 | The GY-521 also accepts 5 V through its regulator; 3V3 keeps the I2C levels at 3.3 V |
| GND | GND | |
| SCL | GPIO22 | I2C clock, 400 kHz |
| SDA | GPIO21 | I2C data |
| INT | GPIO19 | Data-ready interrupt |
| AD0 | GND | I2C address 0x68 |
| XDA, XCL | not connected | |

The GY-521 already has pull-up resistors on SDA and SCL. Keep the wires short (under
10 cm) and fix the board rigidly: any play between the IMU and the bar adds noise.

Battery voltage divider (battery builds): 220 kΩ from battery `+` to GPIO34 (ADC1) and
100 kΩ from GPIO34 to GND. With a full 2S pack (8.4 V) GPIO34 sees 2.63 V, inside the
ADC range with 11 dB attenuation; the firmware multiplies the reading by 3.2. The
divider draws about 26 µA. For a 1S LiPo use two 100 kΩ resistors instead (ratio 2).

## Shopping list (for two sensors)

| Qty | Item | Notes |
| --- | --- | --- |
| 2 | ESP32 DevKit 30 pin, ESP32-WROOM-32, CP2102 | Check "30 pin" and "CP2102" in the listing; buy one spare if cheap |
| 2 | GY-521 MPU-6050 module | Many come with pin headers loose, to be soldered |
| 1 pack | Female-female Dupont jumper wires, 10 cm | 6 wires per sensor |
| 2 | Short USB data cables matching the DevKit connector (micro-USB or USB-C) | Must carry data, not charge-only, for flashing |
| 2 | 2S Li-ion packs (7.4 V) with a connector you can wire to VIN and GND | Chosen option; or small USB power banks with an "always on" mode (some switch off below ~100 mA) |
| 2 + 2 | 220 kΩ and 100 kΩ resistors | Battery voltage divider |
| 4 | Hook-and-loop (velcro) straps, 20–25 mm wide, 30–40 cm long | Main way to fix the case on the bar |
| 8 | M2.5 × 8 mm screws with nuts | To fix the GY-521 and the DevKit in the case (holes to be checked) |
| — | PETG filament | For the case |
| — | Neodymium disc magnets, 4 × 2 mm (already available) | Help only; they hold little |

Optional, LiPo build (per sensor): one 1S LiPo 500–1000 mAh with protection, one TP4056
charger board **with protection** (DW01 + 8205, 6 pins), one 3.3 V low-dropout regulator
(e.g. MCP1700-3302 or HT7333), one slide switch, two 100 kΩ resistors.

No brand is required; any listing matching the description works.

## Power options

| Option | Pros | Cons |
| --- | --- | --- |
| 2S Li-ion pack into VIN (chosen) | Compact, rechargeable, no soldering on the DevKit; battery level readable | The AMS1117 drops 8.4 V to 3.3 V and wastes about 0.6 W as heat at 130 mA; charge the pack with its own charger |
| USB power bank | Nothing to build; safe; easy to swap | Bulkier; some power banks switch off at low current |
| LiPo + TP4056 + LDO into the 3V3 pin | Compact, rechargeable in the case | Soldering needed; LiPo safety; see DevKit limits below |

The ESP32 draws roughly 80–130 mA with BLE active, so a 5000 mAh power bank lasts many
sessions.

**DevKit limits on battery.** The DevKit's own regulator (AMS1117) and its red power
LED are always on and waste current; the USB-UART chip also draws power. Feeding a
regulated 3.3 V into the 3V3 pin bypasses the AMS1117 but not the LED. That is
acceptable for a prototype, not for a finished product, and is why v2 moves to a
different board.

## Reference dimensions (to verify with calipers)

Default values used by the case, from common drawings. Boards from different sellers
differ by a few millimetres: **measure your own boards before printing** (procedure in
`case/README.md`, with the case).

| Item | Default |
| --- | --- |
| DevKit 30 pin, board | 51.5 × 28.3 × 1.6 mm, overall height with module ~ 13 mm |
| GY-521, board | 21.2 × 16.4 × 1.6 mm, two holes Ø 3.0 mm |
| Olympic barbell shaft | Ø 28–29 mm |
| Olympic barbell sleeve | Ø 50 mm |
| Dumbbell handle | To measure (Decathlon plate-loaded dumbbells) |

## Direction for v2 (not in phase 0)

- **Board:** ESP32-C3 or ESP32-S3 mini board with built-in LiPo charger and low quiescent
  current; no always-on power LED.
- **IMU:** lower noise and better bias stability than the MPU-6050, e.g. Bosch BMI270 or
  TDK ICM-42688-P (larger FIFO, better gyroscope), or a CEVA BNO085 with on-chip sensor
  fusion.
- Integrated battery, charging over USB-C, on/off button, OTA firmware updates.
