# hardware

Wiring, bill of materials, power and reference dimensions for the optional liftTracker
sensor, version 1. The parametric 3D-printable case (build123d) will live in `case/`.

Hardware design files in this folder are licensed under the
[CERN Open Hardware Licence v2 – Strongly Reciprocal](LICENSE) (CERN-OHL-S-2.0).

**Status:** parts chosen ([ADR 0012](../docs/adr/0012-sensor-board-xiao-esp32c3.md));
case not started.

## Sensor v1 at a glance

| Part | Choice |
| --- | --- |
| Microcontroller | Seeed Studio XIAO ESP32-C3 (BLE 5, USB-C, built-in LiPo charger, external FPC antenna) |
| IMU | MPU-6050 on a GY-521 breakout (3-axis accelerometer + 3-axis gyroscope) |
| Battery | 1S LiPo 3.7 V, 500 mAh, with protection circuit, JST PH 2.0 lead |
| Power switch | Small slide switch on the battery `+` lead |
| Status LED | Optional external 3 mm LED (the XIAO has no user LED) |
| Mounting | Hook-and-loop (velcro) strap through the case; magnets only as a help |
| Units built | Two identical sensors, same firmware |

## Wiring

| From | To (XIAO ESP32-C3) | Notes |
| --- | --- | --- |
| GY-521 VCC | 3V3 | Keeps the I2C levels at 3.3 V |
| GY-521 GND | GND | |
| GY-521 SDA | D4 (GPIO6) | I2C data, 400 kHz |
| GY-521 SCL | D5 (GPIO7) | I2C clock |
| GY-521 INT | D3 (GPIO5) | Data-ready interrupt |
| GY-521 AD0 | GND | I2C address 0x68 |
| GY-521 XDA, XCL | not connected | |
| Battery `+` | slide switch, then XIAO `BAT+` pad (underside) | |
| Battery `−` | XIAO `BAT−` pad (underside) | |
| Battery divider | 100 kΩ from `BAT+` to A0 (GPIO2), 100 kΩ from A0 to GND | Ratio 2: a full cell (4.2 V) gives 2.1 V on A0 |
| LED (optional) | D10 (GPIO10) → 1 kΩ resistor → LED anode; LED cathode → GND | |

Pins D8 (GPIO8) and D9 (GPIO9) are boot strapping pins: leave them free. The GY-521
already has pull-up resistors on SDA and SCL. Keep the wires short (under 10 cm) and fix
both boards rigidly: any play between the IMU and the bar adds noise.

**Charging.** Plug USB-C into the XIAO with the switch **on**: the built-in charger
charges the cell (the switch disconnects the battery from the charger too). The XIAO's
small charge LED is on while charging.

**Battery safety.** Use cells with a protection circuit, check the polarity of the JST
lead before soldering (sellers differ), do not charge unattended or a swollen cell.

## Shopping list (for two sensors)

The final list with links is kept outside the repository. Any listing matching the
description works; no brand is required.

| Qty | Item | Notes |
| --- | --- | --- |
| 2 | Seeed Studio XIAO ESP32-C3 | Usually comes with the FPC antenna and loose headers |
| 2 | GY-521 MPU-6050 module | Headers to solder |
| 2 | 1S LiPo 3.7 V 500 mAh with protection, JST PH 2.0 | About 35 × 30 × 5 mm |
| 2 | Mini slide switch (SPDT, 2.54 mm pitch) | On the battery `+` lead |
| 4 | 100 kΩ resistors | Battery divider |
| 2 + 2 | 3 mm LEDs and 1 kΩ resistors | Optional status LED |
| — | Thin silicone wire (28–30 AWG), heat-shrink tube | |
| 4 | Hook-and-loop (velcro) straps, 20–25 mm wide, 30–40 cm long | Main way to fix the case on the bar |
| — | M2 screws and nuts | To fix the GY-521 in the case (holes to be checked) |
| — | PETG filament | For the case |
| — | Neodymium disc magnets, 4 × 2 mm (already available) | Help only; they hold little |

A 30-pin ESP32 DevKit (already available) can be used for bench tests with the same
GY-521: SDA GPIO21, SCL GPIO22, INT GPIO19, PlatformIO environment `esp32dev`.

## Power

The XIAO ESP32-C3 with BLE streaming draws roughly 40–90 mA, so a 500 mAh cell lasts
several sessions. `status.battery_mv` reports the cell voltage measured through the
divider; the app warns below about 3.5 V.

## Reference dimensions (to verify with calipers)

Default values used by the case, from common drawings. Boards from different sellers
differ: **measure your own parts before printing** (procedure in `case/README.md`, with
the case).

| Item | Default |
| --- | --- |
| XIAO ESP32-C3, board | 21.0 × 17.5 × 1.2 mm, about 3.5 mm high with components, USB-C on a short side |
| FPC antenna | About 20 × 10 mm, on a short cable (lay it flat against a case wall, away from metal) |
| GY-521, board | 21.2 × 16.4 × 1.6 mm, two holes Ø 3.0 mm |
| LiPo 500 mAh | About 35 × 30 × 5 mm |
| Olympic barbell shaft | Ø 28–29 mm |
| Olympic barbell sleeve | Ø 50 mm |
| Dumbbell handle | To measure (Decathlon plate-loaded dumbbells) |

## Direction for v2 (not in phase 0)

- **IMU:** lower noise and better bias stability than the MPU-6050, e.g. Bosch BMI270 or
  TDK ICM-42688-P (larger FIFO, better gyroscope), or a CEVA BNO085 with on-chip sensor
  fusion.
- A small custom PCB (board, IMU and battery connector on one board), on/off button, OTA
  firmware updates.
