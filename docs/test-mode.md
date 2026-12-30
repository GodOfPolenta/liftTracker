# Test mode

Contract version: **0.7**

A switch, off by default, in the phone app (More) and in the watch app (More). While it is
on, the app writes down what it senses, decides and exchanges, to find out afterwards why a
set was not measured, a message was lost or the incline moved. It also shows the pages used
for testing: movement sensors and cardio machine test on the phone, the sensor on the watch.
Workouts behave the same with it on.

The files hold training and health data. They stay on the device until the user shares or
copies them, are never uploaded by the app and never belong in this repository.

The iPhone and Apple Watch apps have it too, with the differences in `ios.md`.

## Files

Folder `test-log` in the app's external files directory, so that `adb pull` reads it from a
release build too: `/sdcard/Android/data/<package>/files/test-log/`.

| File | Written by | Content |
| --- | --- | --- |
| `events-<yyyyMMdd-HHmmss>.jsonl` | Phone, watch | One JSON object per line. A new file when the switch is turned on and when the app starts with it on |
| `motion-<yyyyMMdd-HHmmss>.csv` | Watch | Raw accelerometer and gyroscope. A new file each time the sensors start |

Times in the names are local. Writing happens off the main thread and is flushed at least every 2 s. The newest
100 files are kept, and nothing is written once the folder holds 200 MB. A failed write never
disturbs the workout.

## Events

Every line has `ns` (`elapsedRealtimeNanos`, the clock of the motion file), `ms` (Unix time)
and `type`; the other fields depend on the type. The same lines go to logcat with the tag
`lifttracker-test`, to follow a workout while it happens; there a line is cut at 1000
characters.

| Type | Device | Fields |
| --- | --- | --- |
| `start` | both | `version` of the app, `device` model, `sdk` |
| `sensors` | watch | `state`: `on`, `off`, `refused` |
| `heart` | watch | Every reading of the heart rate sensor: `at_ns` (its own time since boot), `bpm`, `accuracy` of the reading, `status` last announced by the sensor (-1 is no contact), `kept` (false when it is left out: no contact, or 0) |
| `heart_sensor` | watch | `state`: `on`, `off`, `refused`; `allowed`, `not_allowed` when the system grants or refuses the service its `health` type. `wake_up` with `on` and `refused`: the sensor can wake the watch |
| `screen` | watch | `state`: `on`, `off` (ambient included) |
| `set` | watch | The set to measure: `set`, `reps` planned; both null when none |
| `gap` | watch | `samples` received in the last `period_ms`, when fewer than half of those expected |
| `pushes` | watch | What was measured when a set was confirmed: `set`, `reps`, `found` (0 when the pushes were not clear) |
| `tap` | watch | `action` (`confirm`, `undo`, `start`), `workout`, `set`, `load`, `reps`, `duration_s` (only for a set held for a time) |
| `turn` | watch | Reps or load turned by hand: `reps`, `load` |
| `link` | both | `state`. Watch: `subscribed`, `unsubscribed`, `error`. Phone: the state of the watch link |
| `opening` | watch | A new workout opened the watch by itself. `how`: `activity` (the screen was started), `notification` (only the notification), `phone` (the phone asked for it) |
| `open_watch` | phone | The phone asked the watch to open. `result`: `sent`, `no watch app`, or the error |
| `snapshot` | both | `json` as sent or received (`watch-protocol.md`) |
| `message` | both | `json` of a message from the watch, as sent or received, live values included |
| `routines` | both | The list of routines (`watch-protocol.md`): `count`; on the watch also `made_ms` |
| `begin` | watch | A workout started on the watch: `workout`, `from` |
| `end` | watch | A workout finished or deleted on the watch: `workout`, `done_sets` |
| `written` | phone | `version` of the snapshot the watch has confirmed |
| `treadmill` | phone | Once a second while connected: `phase`, `reconnecting`, `speed_mps`, `incline_percent`, `distance_m`, `bpm`, `bpm_source`, `control` (on), `status` |
| `treadmill_command` | phone | `command` (`incline`, `start`, `stop`, `resistance`), `value`, `result` (null: the belt moved before the answer), `answer_ms` (5000 or more: no answer) |
| `treadmill_machine` | phone | On connecting: `control` (it takes commands), `min_percent`, `max_percent`, `increment_percent` of the incline, null when it cannot be set |
| `machine` | phone | On connecting: `kind`, `protocol` (`ftms`, `cycling_power`, `cycling_cadence`), `min_level`, `max_level`, `increment_level` of the resistance, null when it cannot be set |
| `treadmill_state` | phone | A change of `phase`, `notice` or `off_reason` |

## Motion

CSV with the header `ns,gyro_ns,ax,ay,az,gx,gy,gz`: the times since boot of the
accelerometer and of the gyroscope sample, m/s² with gravity, rad/s, on the watch's axes. One row per accelerometer sample with the last gyroscope
value, before any averaging. The gyroscope is on only in test mode, for this file; its columns are 0 until it
gives a value. The file covers the sets whose speed is measured (`push-speed.md`) and the rests before them.

## Getting the files

- Phone: More → Test mode → Share.
- Watch: `adb pull /sdcard/Android/data/io.github.lifttracker.app/files/test-log`.

Turning the switch off keeps the files; Delete in the phone app and uninstalling remove them.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version |
| 0.2 | Every heart rate reading, with what is left out, the state of its sensor, and the screen |
| 0.3 | Reps are no longer counted: `count` and `learned` removed, `pushes` added |
| 0.4 | `treadmill_command` also for starting the belt |
| 0.5 | 100 files kept instead of 20 |
| 0.6 | `machine`, and `resistance` among the commands |
| 0.7 | The pages used for testing are shown only while it is on |
