# Sensor BLE protocol

Contract version: **0.3** (draft) · Protocol version byte: `1`

This document defines how the liftTracker sensor (ESP32 + IMU) talks to the app over
Bluetooth Low Energy. A Wear OS watch running the liftTracker watch app implements the
same protocol and appears to the phone as one more sensor (see "Watch as a sensor"). The firmware implements it; the app (`:core` parser, `:app`
transport) and the Python BLE recorder consume it.

The sensor sends **raw** samples. All processing (orientation, velocity, reps, sets)
happens on the phone.

## Conventions

- All multi-byte integers are **little-endian**.
- Times on the sensor are microseconds from `esp_timer` (monotonic since boot).
  Packets carry the low 32 bits (`t_us`, wraps every ~71.6 minutes); the receiver
  unwraps them. Time-sync responses carry the full 64-bit value.
- Accelerometer and gyroscope values are the IMU's raw signed 16-bit counts. Scale
  factors follow from the configured ranges (see `SET_CONFIG`).
- Axes are the IMU's own axes, which are marked on the case.

## Advertising and identity

| Item | Value |
| --- | --- |
| Device name | `LiftTracker-XXXX`, where `XXXX` = last two bytes of the Bluetooth MAC in upper-case hex |
| Advertised service | The liftTracker service UUID below |
| Hardware id | The 6-byte factory MAC (eFuse), reported in `status`; stable across firmware updates |
| Standard services | Device Information (`0x180A`): Manufacturer Name, Model Number, Firmware Revision |

Several sensors can be connected at the same time; each is identified by its hardware
id. The app derives the `device.id` of the data model from it.

## Several phones

A sensor can be used from more than one phone (for example two people training with the
same sensors, or a phone and a tablet).

- The firmware accepts up to **2 simultaneous connections** and keeps advertising while
  fewer than 2 centrals are connected.
- No pairing or bonding is required, so no phone "owns" a sensor and switching phones
  needs no reset.
- Streaming is per connection: each central sends its own `START_STREAM` and
  `STOP_STREAM`; the sensor samples while at least one central is streaming and sends
  `data` notifications only to the centrals that are streaming. `first_sample_index`
  restarts at 0 when a central starts streaming, separately for each connection.
- Command responses (indications on `control`) go only to the central that sent the
  command. `status` notifications go to every subscribed central.
- `SET_CONFIG`, `CALIBRATE`, `RESET_CALIBRATION` and `SET_ROLE` change shared state:
  they are refused with result `0x04` while another central is streaming.

At 200 Hz two streams need about 7 kB/s, well within BLE throughput.

## GATT layout

Service UUID: `4ff20001-c796-44ac-b4b4-f42325e1e2ac`

| Characteristic | UUID | Properties | Purpose |
| --- | --- | --- | --- |
| `data` | `4ff20002-c796-44ac-b4b4-f42325e1e2ac` | notify | IMU sample packets |
| `control` | `4ff20003-c796-44ac-b4b4-f42325e1e2ac` | write, indicate | Commands and their responses |
| `status` | `4ff20004-c796-44ac-b4b4-f42325e1e2ac` | read, notify | Firmware version, state, role, battery, counters |

The central requests an ATT MTU of 247 after connecting and a connection interval of
7.5–15 ms while streaming (Android: `CONNECTION_PRIORITY_HIGH`).

## `data` packets

One notification carries a header and `n` consecutive samples. With the default 10
samples per packet at 200 Hz, a sensor sends 20 notifications per second (168 bytes
each, about 3.4 kB/s).

Header (8 bytes):

| Offset | Type | Field | Notes |
| --- | --- | --- | --- |
| 0 | u8 | `protocol_version` | `1` |
| 1 | u8 | `sample_count` | `n`, 1–14 |
| 2 | u16 | `packet_seq` | Increments by 1 per packet, wraps at 65536 |
| 4 | u32 | `first_sample_index` | Index of the first sample since `START_STREAM` (starts at 0) |

Sample (16 bytes, repeated `n` times):

| Offset | Type | Field |
| --- | --- | --- |
| 0 | u32 | `t_us` (low 32 bits of the sample timestamp) |
| 4 | i16 | `ax` |
| 6 | i16 | `ay` |
| 8 | i16 | `az` |
| 10 | i16 | `gx` |
| 12 | i16 | `gy` |
| 14 | i16 | `gz` |

**Loss detection.** The receiver counts lost samples from gaps in
`first_sample_index` (exact) and lost packets from gaps in `packet_seq`. Samples
dropped inside the sensor (IMU FIFO overflow) are counted in `status.fifo_overflows`.
The packet loss rate is reported to the user and stored in recordings.

The timestamp of a sample is taken from `esp_timer` at the data-ready interrupt; the
spacing between samples is set by the IMU's own clock (sample-rate divider), so it is
regular but not exactly the nominal period. The receiver must use `t_us`, never
`index / rate`.

## `control` commands

The central writes `[opcode, payload…]` (write with response). The sensor answers each
command with an indication on the same characteristic: `[opcode | 0x80, result,
payload…]`.

| Result | Meaning |
| --- | --- |
| `0x00` | OK |
| `0x01` | Unknown opcode |
| `0x02` | Invalid parameter |
| `0x03` | Busy (e.g. calibrating) |
| `0x04` | Not allowed in the current state (e.g. config change while streaming) |
| `0x05` | Hardware error (IMU not responding) |

| Opcode | Name | Payload | Response payload |
| --- | --- | --- | --- |
| `0x01` | `START_STREAM` | — | — |
| `0x02` | `STOP_STREAM` | — | — |
| `0x03` | `SET_CONFIG` | `u16 rate_hz`, `u8 accel_range_g`, `u16 gyro_range_dps`, `u8 dlpf_hz`, `u8 samples_per_packet` | — |
| `0x04` | `GET_CONFIG` | — | Same layout as `SET_CONFIG` |
| `0x05` | `CALIBRATE` | `u16 duration_ms` (default 2000) | `i16 accel_offset[3]`, `i16 gyro_offset[3]` (raw counts) |
| `0x06` | `RESET_CALIBRATION` | — | — |
| `0x07` | `SET_ROLE` | `u8 role` | — |
| `0x08` | `IDENTIFY` | `u16 duration_ms` | — |
| `0x09` | `TIME_SYNC` | `u32 token` | `u32 token`, `u64 sensor_time_us` |
| `0x0A` | `REBOOT` | — | — (sent before rebooting) |

Defaults: 200 Hz, ±16 g, ±2000 °/s, DLPF 98 Hz, 10 samples per packet. Supported
values: `rate_hz` 50–500 (divider of 1 kHz), `accel_range_g` 2/4/8/16,
`gyro_range_dps` 250/500/1000/2000, `dlpf_hz` 5/10/20/42/98/188. Configuration,
calibration offsets and role are stored in NVS and survive reboots.

`CALIBRATE` must be run with the sensor lying still with the Z axis vertical. The
sensor averages the samples, removes gravity from the vertical axis and stores the
offsets; streamed samples are already corrected.

`IDENTIFY` blinks the LED quickly for the given duration, so the user can tell which
physical sensor is which.

### Roles

| Value | Role | Used by configuration |
| --- | --- | --- |
| `0` | unassigned | — |
| `1` | `center` | `barbell_center` |
| `2` | `left` | `barbell_ends` |
| `3` | `right` | `barbell_ends` |
| `4` | `left_hand` | `dumbbells` |
| `5` | `right_hand` | `dumbbells` |
| `6` | `implement` | `single_implement` |
| `7` | `left_wrist` | `wrist` |
| `8` | `right_wrist` | `wrist` |

The role is assigned in the app and written to the sensor, so it is remembered when
the sensor reconnects.

## `status`

Read at any time; notified when a field other than `battery_mv` changes, and every
10 s while connected.

| Offset | Type | Field | Notes |
| --- | --- | --- | --- |
| 0 | u8 | `protocol_version` | `1` |
| 1 | u8 × 3 | `firmware_version` | major, minor, patch |
| 4 | u8 × 6 | `hardware_id` | Factory MAC |
| 10 | u8 | `state` | `0` idle, `1` streaming, `2` calibrating, `3` error |
| 11 | u8 | `role` | See roles |
| 12 | u16 | `battery_mv` | `0` = no battery measurement (powered over USB) |
| 14 | u8 | `flags` | bit 0 calibrated, bit 1 low battery, bit 2 IMU error |
| 15 | u32 | `fifo_overflows` | Samples lost inside the sensor since boot |
| 19 | u8 | `device_kind` | `0` ESP32 sensor, `1` watch. Absent (short value) means `0` |

## LED

The LED is optional (the XIAO ESP32-C3 has no user LED; see `hardware/README.md`). Without
it the sensor gives no visual feedback and `IDENTIFY` still answers OK.

| State | LED |
| --- | --- |
| Advertising | Slow blink (1 Hz) |
| Connected, idle | On |
| Streaming | Short blink every 2 s |
| Identify | Fast blink (10 Hz) |
| Error | Double blink |

## Watch as a sensor

The liftTracker Wear OS app turns a watch into a sensor worn on the wrist. It acts as a
BLE peripheral with the same service, characteristics, packets and commands, so the
phone needs no separate code path, no Google Play services library and no pairing beyond
the normal Bluetooth permission. Differences:

| Item | Watch behaviour |
| --- | --- |
| Advertising | The service UUID in the advertisement; the scan response carries service data for the service UUID with the 6-byte `hardware_id`. The watch keeps its own Bluetooth name; the app shows it as `LiftTracker-W-XXXX` from the last two bytes of `hardware_id` |
| `hardware_id` | 6 random bytes created at first launch and stored on the watch, with the locally administered bit set (`byte0 \| 0x02`); the real MAC is not available to apps |
| `device_kind` | `1` |
| Default role | `left_wrist` (changed with `SET_ROLE`) |
| Samples | One sample per accelerometer event, paired with the latest gyroscope event. `t_us` is the accelerometer event time (`SensorEvent.timestamp`, the watch's `elapsedRealtimeNanos` clock) in µs |
| Units | Android reports SI values; the watch converts them to counts for ±16 g and ±2000 °/s (`counts = round(value / full_scale · 32768)`, clamped), so the phone decodes them like MPU-6050 data |
| `SET_CONFIG` | `rate_hz` 50 or 100 (others: `0x02`); ranges must be 16 g and 2000 °/s; `dlpf_hz` is ignored and reported as `0` |
| `CALIBRATE`, `RESET_CALIBRATION` | Answer OK with zero offsets: watch sensors are calibrated by the system |
| `IDENTIFY` | Vibrates for the given duration |
| `battery_mv` | Watch battery voltage |
| `fifo_overflows` | Samples dropped by the watch app because notifications could not keep up |
| Multiple phones | One connection at a time |

The watch sample rate is nominal: real intervals vary by a few milliseconds, which is why
the algorithm always uses the measured `dt`.

## Watch as a heart rate monitor

The Wear OS app has a second, independent mode that turns the watch into a standard
Bluetooth heart rate monitor, so gym equipment (for example a treadmill console with a
heart-rate-controlled program) and other apps can pair it like a chest strap. It uses the
Bluetooth SIG profile, not the liftTracker sensor service, and runs in its own foreground
service. It has no icon of its own: it opens from **More** on the watch app's screen, when no
workout is in progress. The sensor mode above is unchanged.

| Item | Behaviour |
| --- | --- |
| Source | `Sensor.TYPE_HEART_RATE` from the Android `SensorManager` (no Google Play services). Readings `<= 0` or with accuracy `SENSOR_STATUS_NO_CONTACT` are ignored |
| Services | Heart Rate `0x180D`, Battery `0x180F`, Device Information `0x180A` |
| Heart Rate Measurement `0x2A37` | Notify. 2 bytes: flags, then heart rate as `u8` bpm. Flags `0x06` (sensor contact supported and detected) while a reading is fresh, `0x04` (supported, not detected) with heart rate `0` when no valid reading arrived in the last 10 s. No energy expended, no RR intervals |
| Notification rate | Once per second to every subscribed central, repeating the latest value, like a chest strap |
| Body Sensor Location `0x2A38` | Read, `0x02` (wrist) |
| Battery Level `0x2A19` | Read and notify, percent `0..100`, notified when it changes |
| Manufacturer Name `0x2A29`, Model Number `0x2A24` | Read, `liftTracker` and `Wear OS HR` |
| Security | No pairing or bonding required; every attribute is readable without encryption |
| Advertising | Connectable, `0x180D` in the advertisement, the watch's Bluetooth name in the scan response (dropped if it does not fit). Advertising continues while fewer than 2 centrals are connected |
| Connections | Up to 2 at a time (for example the treadmill console and the phone) |

## Time synchronisation

Each sensor has its own clock. The app maps every sensor's `t_us` to its own monotonic
clock (`elapsedRealtimeNanos`) so streams from several sensors line up within about
5 ms.

1. **Round trips.** The app sends `TIME_SYNC` with a token, recording its send time
   `t0`; the sensor replies with its 64-bit time `ts` taken when the command arrives;
   the app records the receive time `t1`. One exchange gives an offset estimate
   `ts − (t0 + t1) / 2` with uncertainty `(t1 − t0) / 2`.
2. **Bursts.** At connection the app sends 20 exchanges, and then one burst of 5 every
   5 s while streaming. In each burst only the exchange with the smallest round trip is
   kept (it has the least queueing delay).
3. **Offset and drift.** A linear fit `ts = a + b · t_phone` over the kept exchanges of
   the last 60 s gives the offset `a` and the clock drift `b − 1` (crystal drift is
   typically under 50 ppm, i.e. 3 ms per minute, so the fit must be kept up to date).
4. **Cross-check.** The minimum of `t_rx − t_sample` over the data packets (receive time
   minus mapped sample time) must stay positive and stable; a jump means the mapping is
   wrong and triggers a new burst.
5. **Rigid-body refinement.** In `barbell_ends` both sensors are on the same rigid bar,
   so their vertical accelerations are almost identical. The app refines the relative
   offset by cross-correlating them over each set.

The method and its measured accuracy are reported in the acceptance tests
(`algorithm.md`, measurement protocols).

## Versioning

`protocol_version` changes when the packet or command layout changes incompatibly. The
app refuses sensors with an unknown major protocol version and asks the user to update
the firmware. New opcodes and new trailing `status` fields are backwards compatible.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First draft |
| 0.2 | Several phones: up to 2 connections, per-connection streaming; LED optional |
| 0.3 | Watch as a sensor; wrist roles; `device_kind` in `status` |
| 0.4 | Watch as a standard heart rate monitor (separate mode, SIG Heart Rate profile) |
