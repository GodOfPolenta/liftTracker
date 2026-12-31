# Workout on the watch

Contract version: **0.20** · Status: draft

How the workout in progress reaches a Wear OS watch and how sets confirmed there come
back (ADR 0017). Three parts implement it: the web app (`web/src/lib/watch.ts`) makes
snapshots and applies events, the Android app carries both unchanged (it only looks for the
`done` and `undo` of the set a treadmill session is recorded for, `treadmill.md`), the
watch app (`:wear`, logic in `:core`) shows snapshots and makes events.

The Apple Watch app uses the same messages and rules over another transport (`ios.md`). A Garmin watch
follows the same rules with messages of its own, which the Android app or the server translates (`garmin.md`).

## Snapshot (web app → watch)

JSON, always complete: a new one replaces the previous one.

```json
{
  "schema": "lifttracker.watch/1",
  "acks": { "4f1c2a9be07d": 12 },
  "heart_acks": { "4f1c2a9be07d": 1797955075 },
  "workout": {
    "id": "0198…",
    "name": "Push",
    "rest_end_ms": 1797955200000,
    "loads": [[2, 4, 6, 8]],
    "exercises": [
      { "name": "Dumbbell bench press", "weighted": true, "load_label": "kg per hand", "reps_label": "reps", "loads": 0, "speed": false, "icon": "dumbbell-bench-press" }
    ],
    "sets": [
      {
        "id": "0198…", "ex": 0, "label": "2/4", "type": "normal", "target": "8–10",
        "load": 20, "reps": 10, "reps_follow": true, "rest_s": 120, "done": false
      }
    ]
  }
}
```

| Field | Meaning |
| --- | --- |
| `acks` | Per watch id, the last event `seq` already applied. The watch drops those events |
| `heart_acks` | Per watch id, the time (Unix time, s) of the last heart rate sample already stored. The watch drops the samples up to it. May be absent |
| `workout` | `null` when no workout is in progress |
| `started_ms` | When the workout began (Unix time, ms), moved forward by its pauses: `now - started_ms` is the time trained. May be absent |
| `can_end` | `true`: the web app knows the event `end`, so the watch offers to finish the workout. Absent: it is finished on the phone |
| `begun_on` | The id of the watch the workout was started on ("Starting on the watch"). Absent for one started on the phone |
| `rest_end_ms` | End of the running rest (Unix time, ms), or `null`. Also `null` while the workout is on hold on the phone: the watch goes on showing the set to do, and a `done` or `start` resumes the workout |
| `rest_beep` | `true`: at the end of a rest the watch also beeps, as an alarm, so on vibrate or silent too. Absent: it only vibrates. Only the Wear OS app reads it |
| `loads` | Lists of loads the gym can make, in the unit of `load_label`, ascending, shared by the exercises that use the same one |
| `exercises[].loads` | Index into `loads`, or `null` when unknown: the watch then offers steps of 2.5, in the unit of `load_label` |
| `exercises[].weighted` | `false`: no load is shown |
| `exercises[].count` | `false` for exercises without reps: the watch then shows no reps and confirms the set as it is. Otherwise absent: the watch confirms no set without reps. (`true` made watch apps before 0.6 count them) |
| `exercises[].speed` | `true`: the watch measures the pushes of its sets (`push-speed.md`), never when the profile has `push_speed` false. Absent: `false` |
| `exercises[].timed` | `true`: its sets are held for a time. The watch starts and stops them ("Timed sets" below). Absent: `false`. Always together with `count: false` |
| `exercises[].cardio` | `true`: walking, running, a machine: the watch shows the heart rate large and starts and stops the time ("Cardio" below). Absent: `false`. Never with `timed`, always with `count: false` |
| `exercises[].distance_label`, `exercises[].distance_unit_m` | Only with `cardio`: the unit a distance is shown in, ready to show (`km` or `mi`), and how many metres it is |
| `exercises[].group` | For an exercise done in turns with others: name of the group, its letter and the place in it, ready to show ("Superset A1", "Circuit B3"). Absent for one on its own |
| `exercises[].icon` | File of its icon, without `.webp`, in `web/public/exercise-icons/`: `back-squat`, or `woman/back-squat` for who has the woman as figure. The watch apps carry those files; one they do not have, or no field, shows no icon. Only letters, digits, `-` and one `/` are accepted. Not sent to Garmin watches |
| `load_label`, `reps_label` | Ready to show, in the user's language. `load_label` begins with the unit, `kg` or `lb` |
| `sets` | In the order they are done, supersets already interleaved (warm-ups first, then the working sets in rounds), an exercise begun before its turn ahead of the ones not begun, and one asked for on the phone ahead of all. The set to do is the first with `done` false |
| `sets[].id` | Id to send back in the events: of a set, or of one side of it ("Timed sets" below) |
| `sets[].ex` | Index into `exercises` |
| `sets[].label` | Position to show, for example `2/4` or `Warm-up` |
| `sets[].target` | Planned reps to show, or `null` (always for a warm-up) |
| `load`, `reps` | Numbers to show, or `null`. `load` is in the unit of `load_label`: kg as stored, or pounds for who reads imperial units (`design.md`, "Units") |
| `sets[].reps_follow` | `true`: a corrected number of reps goes down to the later sets (below). The web app sends it for every set that is not a warm-up. Absent: `false` |
| `sets[].goal_s` | Only for a timed or cardio exercise: the seconds to hold or to go on for, or `null` without a goal |
| `sets[].goal_m` | Only for a cardio exercise: the metres to cover, or `null` |
| `sets[].distance_m` | Only while a machine is recorded for this set: the metres covered so far. The phone app adds it to the snapshot of the page, at most every 10 s. Absent: not known |
| `sets[].started_ms` | Only for a timed or cardio exercise: when the time of the set starts or started (Unix time, ms; it can be a few seconds ahead), or `null` when it is not running. Only the set to do can have it, and `rest_end_ms` is then `null` |
| `sets[].recording` | `true` while a session of a treadmill or another machine is being recorded for this set (`treadmill.md`, `cardio-machines.md`): confirming it would end that session, so the watch asks first (below). Absent: `false` |
| `rest_s` | Rest after this set, also between two exercises of a superset; `0` when the next one follows at once |

## Events (watch → web app)

```json
{
  "schema": "lifttracker.watch-events/1",
  "watch": "4f1c2a9be07d",
  "events": [
    { "seq": 13, "workout": "0198…", "set": "0198…", "type": "done", "load": 22, "reps": 3, "pushes": [[1797955061240, 0.92, 0.38], [1797955065040, 1.04, 0.37], [1797955069120, 1.24, 0.38]], "at_ms": 1797955080000 },
    { "seq": 14, "workout": "0198…", "set": "0198…", "type": "undo", "at_ms": 1797955083000 }
  ]
}
```

`routines` in the message is the `made_ms` of the routines the watch holds ("Routines on the watch"), absent when it has none.

`watch` is a random id made at first launch; `seq` starts at 1 and grows by 1 per event.
The message always holds every event not yet acknowledged, oldest first.

`pushes` is there only when the watch measured the set: per rep, in order, the start of the push (Unix
time, ms), its duration (s) and its stroke (m).

`type` is `done`, `undo`, `start`, `begin` or `end`. `start` and the `duration_s` of a `done` are only sent for timed exercises, so
only to a web app that knows them; `begin` only for a routine it sent, `end` only for such a workout or with `can_end`.

Rules for the watch:

- An event is stored before it is sent and removed only when `acks[watch] >= seq`.
- All events in the queue are sent when the phone subscribes, after each new event, and
  after a snapshot that still leaves some in the queue (at most once every 2 s).
- What is shown is the last snapshot with the queue applied on top. A done set starts
  the rest of its `rest_s` from `at_ms`; an undone set removes it. A load changed
  while confirming is carried to the later sets not done of the same exercise and `type`
  that had the same one. Reps stay on their set, with two exceptions: if it had none, they
  also fill those later sets that have none; with `reps_follow` they go to those that had
  both the same load and the same reps before. The web app does the same.
- The last snapshot is stored too, so the watch app can restart without the phone.

Rules for the web app:

- Events with `seq` up to the stored acknowledgement are skipped; the others are applied
  in order and the acknowledgement is stored, whether they could be applied or not.
- `load` of a `done` comes back in the unit it was shown in, and the web app turns it into kg. The number the watch was
  given leaves the stored load exactly as it is. Events still
  waiting on the watch while the choice of units changes are read in the new unit: a limit accepted, it is made once.
- `done` on a set still to do sets load and reps and ticks it, with `at_ms` as its end
  (never later than now). On a set already ticked it does nothing: the first
  confirmation wins.
- With `pushes`, the set also gets its `pushes` (`data-model.md`). A broken list is dropped, not the event.
- `undo` unticks a set and takes them away again.
- A `done` for a workout that was finished in the meantime puts the set back into it:
  finishing drops the sets not ticked, so the page keeps the last workout as it was
  before finishing.

## Next exercise and list of the workout

Both are only read, and come from the snapshot with the queue on top: nothing new is sent, and they work without the phone. The rules are the same
in `android/core`, `ios/Core` and `garmin/source/Core.mc`, each with the same cases in its tests.

**Next exercise.** After the set to do, the first set not done in `sets`. When it is of another exercise, its name is the next exercise, with its place in the
group, if any, before it: the last word of `group` ("A2" of "Superset A2"). When it is of the same exercise, or there is none, nothing is said.

**List.** One row for each of `exercises` that has sets, in that order.

- Entries of `sets` with the same part of the `id` before a colon are one set, done when all of them are. A load or reps are those of the first.
- Warm-ups are left out, unless the exercise has nothing else.
- The row that holds the set to do is the current one. A row is **done** when all its sets are, **begun** when some are, else **to do**.
- Rows next to each other whose `group` is the same without the digits at its end ("Superset A") stand under it as a heading, and each has its place ("A1") before the name.
- **Runs.** Sets next to each other with the same load are a run: `22 kg × 10, 10, 9 reps`, the unit being the first word of `load_label`, and `reps_label` after the last of the
  reps ("rep" for a single 1 when the label begins with "reps"). Without a load, or with `weighted` false, only the values: `8, 8 reps`. A value that is not
  known is left out, and with it a run left empty; a load without values is said alone (`22 kg`). With more than one run, each has its own line, and so has the count before them ("3 sets:", "1 of 4 done:").

| Row | Lines under the name |
| --- | --- |
| done | the runs of its sets, with their reps |
| begun | "1 of 4 done: " and the runs of the sets done |
| to do | "3 sets · " and the runs, with `target`, or else `reps`; when all the sets are alike the value is said once: `3 sets · 8 kg × 12–15 reps` |

For a `timed` or `cardio` exercise, or one with `count` false, the snapshot does not say what was done. So a row done says "3 sets" and one begun "1 of 3 done", without values. A row
to do has the goal: `goal_s` as `1:00` or `30:00`, else `goal_m` as `3 km`, with the load before it if any: `3 sets · 10 kg × 1:00`. Without a goal
it says "3 sets", with the load if any.

"5 sets of 20 done" ("5 of 20 done" on Garmin watches) above the list counts the entries of `sets`, as the question on finishing does.

How it opens, closes and looks is in `design.md`.

## Routines on the watch

The watch keeps the routines and can start one, with or without the phone (ADR 0041). It still knows no training rule: the web app
prepares every routine as the workout it would be if it started now, with loads, warm-ups, rests and order already worked out.

```json
{
  "schema": "lifttracker.watch-routines/1",
  "made_ms": 1797955000000,
  "routines": [
    { "about": "6 exercises, about 55 min", "workout": { "id": "0198…", "name": "Push", "loads": [], "exercises": [], "sets": [] } }
  ],
  "days": { "2026-12-30": [[0, "Planned for today"], [2, "Last time on Saturday"], [1, "Planned for Friday"]] }
}
```

| Field | Meaning |
| --- | --- |
| `made_ms` | When the list was made (Unix time, ms). A newer list replaces the whole one before. It always grows, also with the clock of the phone set back |
| `routines[].workout` | As `workout` of the snapshot, nothing done and no rest running. Its `id` is that of the prepared workout |
| `routines[].about` | A line on its length, ready to show |
| `days` | For today and the next 6 days (local date), the routines in the order the home page would propose them that day: index into `routines` and a line on why, ready to show. The first is the next routine. After the last day the order of the last one holds, without the lines |

- It is written to `snapshot` like a snapshot, told apart by its `schema`. A watch app that does not know it drops it.
- The phone sends it only while no workout is in progress: when the watch subscribes, and when it changes. The web app makes a new one when
  something in it is different and after every finished workout, at most every few seconds.
- The watch stores it, then answers with an events message, also with no events, whose `routines` is the new `made_ms`. The web
  app keeps the prepared workouts of that list and of the later ones.
- A routine without sets is left out; at most 30 are sent, in the order of today.

## Starting on the watch

```json
{ "seq": 15, "workout": "0199…", "type": "begin", "from": "0198…", "sets": ["0199…", "0199…"], "at_ms": 1797955200000 }
{ "seq": 40, "workout": "0199…", "type": "end", "at_ms": 1797958800000 }
```

Rules for the watch:

- `begin` copies the prepared workout `from`, with a new id for the workout and for each set, in the order of `sets`: the same routine can be
  started again before the phone is back. Ids are UUIDv7. An id in `sets` may have a part after a colon, for the entries of one
  set: the copy keeps that part, and entries with the same part before the colon get the same new id. No answer is awaited: the workout is on the screen at once.
- The copy is stored and shown as if it were a snapshot, with the queue on top, until the phone acknowledges its `begin`. Until then it comes before
  the workout of a snapshot. From then on the snapshot alone counts.
- A routine started after `made_ms` goes to the end of the list, without its line, until a new list comes. Not if that workout was thrown away.
- `end` finishes the workout. The watch stops showing and measuring it at once, and says that it is kept there until the phone has it.
  With no set done, the workout is thrown away: the watch asks first.
- A workout started here does not make the watch open by itself again when it comes back in a snapshot.

Rules for the web app:

- `begin` makes the workout from its own copy of the prepared one, started at `at_ms` (never later than now). One it already has, or a `from`
  it no longer knows, is skipped, with the events after it.
- Only one workout is in progress, the one started last. The other is finished at the end of its last set, or thrown away if it has none done. So a workout
  forgotten open on the phone does not stop a new one on the watch.
- `end` finishes a workout in progress as "Finish" does, at `at_ms`; more than 3 hours after its last set, at the end of that set. Without a set done
  the workout is thrown away. On a finished one it does nothing.
- The page that corrects a finished workout sends no `can_end`.

What needs the phone: a session on a treadmill or another machine, and changing exercises. A routine changed elsewhere reaches the watch when the app is
opened on the phone.

## A set being recorded on a machine

Confirming a set also ends the session recorded for it, and stops the belt of a treadmill. So with `recording` the watch does not
confirm at the first tap: it asks "Stop the recording?".

- "Go on" is where the confirm button was, so a second touch in the same place changes nothing; "Stop" is above it, and takes no tap
  in the first 0.8 s.
- Without an answer the question goes away after 6 s, and also when the wrist goes down, the set changes or the recording ends.
- "Stop" sends the usual `done`. Every other set is still confirmed with one tap.
- The machine's own stop button, its safety key and the buttons on the phone act at once, as before.

## Timed sets

A plank is started and stopped on the phone or on the watch, in any mix: both show the same time, counted from
`started_ms`.

- **Start.** The time starts 5 s after the tap, to get into position. The watch sends `start` with `at_ms` = the moment
  the time starts. It ends the rest. If the set is already running or done, the first one wins.
- **While running** the time counts up. At the start and when `goal_s` is reached the watch vibrates; it then goes on
  counting until it is stopped.
- **Stop** is a `done` with `at_ms` = the moment of the tap and `duration_s` = the full seconds since `started_ms`,
  the number on the screen. The web app stores them as `ended_at` and `duration_s`, and `started_at` = `at_ms` minus `duration_s`.
  A `done` without `duration_s` leaves the one of the set as it is.
- **Cancel.** A stop before a full second has passed, so also during the 5 s, is no set: the watch sends
  `undo`. On a set not done, `undo` takes `started_ms` away.
- `undo` of a done set also takes `started_ms` away, and its goal is the planned one again.
- **Two sides.** A set held on one side and then on the other (side plank) is two entries of `sets`, one after the other:
  `id` is that of the set with `:right` and `:left` after it, `label` says the side ("1/3 right"), and the first has `rest_s` 0.
  Each has its own `goal_s`, `started_ms` and events; the watch treats them as any two sets. The web app puts the two times in the
  same set, which is done when the left side is.
- Clocks of phone and watch are taken as equal, as for `rest_end_ms`.

## Cardio

A set of an exercise with `cardio` shows the heart rate in place of the wheels, and how far along the goal is.

- **Start.** A session recorded on a machine starts it: `recording` is `true` and `started_ms` is when the session began, whatever was
  started before. Without one, "Start" on the watch sends `start` as for a timed set, but the time runs from the tap: nobody has to get into position.
  A `recording` without `started_ms` comes from an older phone app: the set is running and its time is not known.
- **Goal.** `goal_s` when there is one, else `goal_m`. A ring along the edge fills up from empty to the goal: seconds since `started_ms` out of
  `goal_s`, or `distance_m` out of `goal_m`. Without a goal, and for `goal_m` without `distance_m`, there is no ring. When the goal is reached the watch
  vibrates once and says so; the time goes on. The start itself does not vibrate.
- **Stop** asks first, with the question of "A set being recorded on a machine", with or without a machine: a session can be long. With `recording`
  the `done` has no `duration_s`, since the values come from the machine; without it `duration_s` is the full seconds since `started_ms`.
- **Rest.** Between two sets the rest is the one of every other exercise: the ring that empties, with the time left large in the middle.
- **Heart rate not read:** the time takes its large place, and "♥ --" stays small at the top.
- The set on the phone shows the same time, and can be stopped there.

## Heart rate (watch → web app)

While the snapshot holds a workout and the heart rate permission is given, the watch
measures (`Sensor.TYPE_HEART_RATE`; readings `<= 0` or without contact are ignored). Every
5 seconds (aligned to Unix time) the mean of the valid readings is one sample, dated with
the start of its window; a window without readings gives none. A reading counts at the time
the sensor measured it, not when it arrived: with the screen off the system may deliver
several together.

```json
{
  "schema": "lifttracker.watch-heart/1",
  "watch": "4f1c2a9be07d",
  "workout": "0198…",
  "samples": [[1797955080, 128], [1797955085, 131]]
}
```

- `samples` are `[Unix time in seconds, bpm]`, strictly increasing over the life of the
  watch app, of one workout per message, at most 720 per message, oldest first.
- Samples are stored before they are sent and removed only when `heart_acks[watch]` is at
  least their time. At most 12 hours are kept; beyond that the oldest go.
- The samples not acknowledged are sent when the phone subscribes, then once a minute, when
  the workout disappears from the snapshot, and after a snapshot that acknowledges some and
  leaves others (at most once every 2 s).
- The web app adds them to the `heart_rate` of that workout (`data-model.md`), in progress or
  finished, skipping times it already has, then acknowledges. Samples of a workout it does
  not have (discarded or deleted) are acknowledged and dropped.

### Live value (watch → Android app)

Every 5 s while measuring and subscribed: `{"schema": "lifttracker.watch-live/1", "watch":
"…", "bpm": 131, "at_ms": 1797955088000}`. The Android app keeps the last one for the
treadmill (`treadmill.md`) and does not hand it to the page. It is never stored or repeated.

## Bluetooth transport

The watch is the peripheral. Conventions of `ble-protocol.md` apply.

| Item | UUID | Properties |
| --- | --- | --- |
| Service | `4ff20010-c796-44ac-b4b4-f42325e1e2ac` | |
| `snapshot` | `4ff20011-c796-44ac-b4b4-f42325e1e2ac` | write (with response) |
| `events` | `4ff20012-c796-44ac-b4b4-f42325e1e2ac` | notify |

- Advertising: service UUID in the advertisement; service data for it with the 6-byte
  watch id in the scan response. No pairing. The watch goes on advertising
  while a phone is subscribed, and a new subscriber replaces the previous one: the phone's
  system keeps its own connection to a paired watch, so the watch cannot tell when only
  the app has died.
- The phone listens without pauses for the first minute of a search, since a waiting watch advertises only about
  once a second; after that it saves battery.
- A message is the gzip of its UTF-8 JSON, cut into frames no longer than ATT MTU − 3.
  The first byte of a frame holds flags: bit 0 first frame, bit 1 last frame. The rest is
  data. A first frame discards an unfinished message, so a sender finishes one message before it starts the next. A message is at most 64 KiB
  compressed and 512 KiB uncompressed; a larger or broken one is dropped.
- After connecting the phone requests an MTU of 247, subscribes to `events`, then writes
  the current snapshot, and again whenever it changes. A snapshot that changed while
  another was being written is sent once, in its latest form.
- With the option on, the phone looks for the watch while a workout is in progress and, for the routines and for what was done on the watch, while
  the app is on the screen: then for at most a minute after it was opened or the option was turned on, without a notification. A link without a workout ends when the app leaves the screen.
- An update of the watch app replaces its service while the paired watch stays connected, and the
  subscription is lost with it. When the service changes, the phone ends the session and connects again.
- A subscription alone does not take a waiting watch out of its waiting ("Opening by itself"): only a snapshot with a workout does. It connects to the first watch found and remembers its id; from then on only to
  that one, until the option is turned off and on again.

## Opening by itself

The workout starts on the phone and the watch opens on it, without being touched (switch "Open with the
workout" in the watch's More, on by default).

- **Waiting.** After the app has been opened once and Bluetooth allowed, its service stays on while the switch
  is on, also after a restart of the watch and an update of the app. Without a workout for 10 minutes and with
  the screen closed it only waits: it advertises in low power mode, reads no sensor, runs no timer and shows
  a silent notification. The icon on the watch face, which leads back to the workout, is there only with a workout, never while
  the service waits or in those 10 minutes. The two notifications are separate: the one of the workout is removed when it
  ends, wherever it was finished, and the silent one is not marked as ongoing. After a restart
  (once the watch has been unlocked: Android starts no app before) or an update it waits at once, unless a workout was used in the last 3 hours. With the switch off it stops
  instead, does not open by itself, and the app must be opened by hand.
- **Abandoned workout.** A workout without phone and taps for 3 hours is no longer shown or measured, and the
  watch goes back to waiting. Queue and samples stay stored; the next snapshot, or opening the app, brings
  it back.
- **Opening.** A snapshot with a workout other than the one shown last opens the workout screen and turns the
  display on, once per workout, unless the screen is already open with the display lit. Android lets an app in the
  background do this only with "Display over other apps", which Wear OS 4 and later offer only through `adb` (see
  `android/README.md`). The watch also posts a notification with vibration and a full screen intent, which
  the system may show as a card to tap; it goes away when the screen opens or the workout ends.
- **Opened by the phone.** At the first snapshot of a workout without `begun_on` the phone also asks the watches with our app (capability `lifttracker_workout`) to open
  `lifttracker://watch/workout`, through Google Play services (ADR 0040). The watch then shows the workout screen and turns the display on, unless
  its switch is off. The address carries no data: the workout comes with the snapshot.
- **Closing.** When the workout ends, finished or discarded on the phone, or is abandoned, the workout screen
  closes by itself and the watch face is back. The service goes on: it still sends what is left. Opened by hand
  without a workout, the screen stays.
- Otherwise the phone changes nothing: it looks for the watch from the start of a workout, as before.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version |
| 0.2 | Heart rate: samples with `heart_acks`, live value; messages are sent one after the other |
| 0.3 | Counted reps: `count` and `each_side` in the snapshot, `counted` and `started_ms` in `done` |
| 0.4 | Heart rate readings count at the time they were measured, not when they arrive |
| 0.5 | `reps_follow`: corrected reps of a planned range go down to the later sets |
| 0.6 | No reps are counted: `each_side`, `counted` and `started_ms` removed, `count` only `false`. Speed of the pushes: `speed` and `pushes` |
| 0.7 | The Android app reads `done` and `undo` of the set recorded on the treadmill; messages unchanged |
| 0.8 | The watch waits for the phone in low power mode and opens by itself with a new workout; messages unchanged |
| 0.9 | `group`: place of an exercise in its superset or circuit |
| 0.10 | Timed sets: `timed`, `goal_s`, `started_ms`, the event `start`, `duration_s` in `done` |
| 0.11 | Loads are in the unit the person reads, kg or pounds; the watch app is unchanged |
| 0.12 | `sets[].recording`: the watch asks before confirming a set being recorded on a machine |
| 0.13 | `rest_beep`: the watch beeps too at the end of a rest |
| 0.14 | `reps_follow` also with a fixed number of reps; the watch apps are unchanged |
| 0.15 | `speed` also depends on the profile (`push_speed`); the watch apps are unchanged |
| 0.16 | The phone asks the watch to open when a workout starts; messages unchanged |
| 0.17 | Routines on the watch, `begin` and `end`, `started_ms`, `can_end`, `begun_on`: a workout started and finished on the watch, also without the phone. Wear OS only for now |
| 0.18 | A set held on each side is two entries, `<id>:right` and `<id>:left`; the watch apps are unchanged |
| 0.19 | Cardio: `cardio`, `distance_label`, `distance_unit_m`, `goal_m`, `distance_m`; `goal_s`, `started_ms` and `start` also for it. An older watch app goes on as it did |
| 0.20 | Next exercise and list of the workout on the watch; no other change to the messages than the optional `exercises[].icon` |
