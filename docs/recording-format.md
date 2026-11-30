# Sensor recording format

Contract version: **0.2** (draft) · `format_version`: `1`

A recording ("dump") stores everything the phone received from one or more sensors
during a session, so the algorithm can be replayed offline exactly as it ran live. It
is written by the app and by the Python BLE recorder, and read by the app (replay),
the Python tools and the golden tests. See ADR 0007.

## Container

One ZIP file named `<started_at>_<short-id>.lt-rec.zip`, e.g.
`20261130T091500Z_3f2a.lt-rec.zip`.

| Entry | Required | Content |
| --- | --- | --- |
| `meta.json` | yes | Session metadata (below) |
| `sensors/<hardware_id>.bin` | yes, one per sensor | Raw BLE `data` packets as received |
| `sync/<hardware_id>.jsonl` | yes, one per sensor | Time-sync exchanges |
| `status/<hardware_id>.jsonl` | no | `status` notifications |
| `events.jsonl` | no | Algorithm output and app events |
| `labels.json` | no | Ground truth, added after the session |

`hardware_id` is the 12-character lower-case hex MAC (for a watch, its random hardware
id, see `ble-protocol.md`). A watch is recorded exactly like an ESP32 sensor, with
`"mounting": {"implement": "wrist", "position": "left"}`. Recordings of real training
sessions are private data: they are never committed. Anonymous samples for tests live
in `tools/samples/`.

## `meta.json`

```json
{
  "format_version": 1,
  "recording_id": "0193…",
  "created_by": {"app": "lifttracker-android", "version": "0.1.0"},
  "phone_clock": {
    "monotonic_start_ns": 123456789000,
    "wall_clock_start": "2026-11-30T09:15:00.000Z"
  },
  "sensor_config": "barbell_ends",
  "sensors": [
    {
      "hardware_id": "a1b2c3d4e5f6",
      "name": "LiftTracker-E5F6",
      "role": "left",
      "firmware_version": "0.1.0",
      "protocol_version": 1,
      "config": {"rate_hz": 200, "accel_range_g": 16, "gyro_range_dps": 2000, "dlpf_hz": 98, "samples_per_packet": 10},
      "calibration": {"accel_offset": [12, -40, 85], "gyro_offset": [-3, 7, 1]},
      "mounting": {"implement": "barbell", "position": "sleeve_end"}
    }
  ],
  "setup": {"bar_sensor_distance_m": 2.05},
  "planned": [{"exercise": "back_squat", "load_kg": 100, "load_mode": "total", "reps": 5}],
  "stats": {"packets_received": 2400, "packets_lost": 3, "samples_lost": 30}
}
```

`planned` is optional and lists what the user intended to do, in order (it helps
labelling and lets the algorithm use exercise-specific parameters). Exercise names use
catalog keys, never personal identifiers.

## `sensors/<hardware_id>.bin`

A sequence of records, in receive order:

| Type | Field | Notes |
| --- | --- | --- |
| u64 | `rx_ns` | Phone monotonic time when the notification was received |
| u16 | `length` | Packet length in bytes |
| bytes | `packet` | The `data` notification exactly as received (`ble-protocol.md`) |

All integers little-endian. Packets are never modified, re-ordered or de-duplicated.

## `sync/<hardware_id>.jsonl`

One JSON object per line, one line per `TIME_SYNC` exchange:

```json
{"t0_ns": 123456800000, "t1_ns": 123456815000, "token": 17, "sensor_time_us": 98765432100}
```

## `status/<hardware_id>.jsonl`

```json
{"rx_ns": 123456900000, "state": "streaming", "battery_mv": 3920, "flags": 1, "fifo_overflows": 0}
```

## `events.jsonl`

Output of the algorithm as it ran live, plus app events, one per line, with the phone
monotonic time `t_ns`:

```json
{"t_ns": 123460000000, "type": "set_started", "set": 1}
{"t_ns": 123461200000, "type": "rep", "set": 1, "side": "both", "index": 1, "mean_velocity_mps": 0.62, "peak_velocity_mps": 1.05, "rom_m": 0.58}
{"t_ns": 123475000000, "type": "set_ended", "set": 1, "reps": 5}
{"t_ns": 123476000000, "type": "user_mark", "note": "re-racked"}
```

The algorithm version is recorded in every `rep` and `set_*` event as `"algo": "0.1"`.

## `labels.json` (ground truth)

Added after the session by hand (from notes or from a video), and used for tuning and
for the acceptance tests:

```json
{
  "labeled_by": "manual",
  "method": "video",
  "sets": [
    {
      "start_ns": 123460000000,
      "end_ns": 123475000000,
      "exercise": "back_squat",
      "load_kg": 100,
      "load_mode": "total",
      "reps": 5,
      "reps_left": null,
      "reps_right": null,
      "rom_measured_m": [0.57, 0.58, 0.58, 0.56, 0.57]
    }
  ],
  "disturbances": [
    {"start_ns": 123450000000, "end_ns": 123455000000, "kind": "unrack"}
  ]
}
```

`method` is `video` (start and end times taken from a synchronised video) or `notes`
(rep counts only; times are approximate). `disturbances` lists movements that must
**not** produce reps (unracking, re-racking, plate changes, walking with a dumbbell).

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First draft |
| 0.2 | Watch recorded as a sensor (`mounting.implement` = `wrist`) |
