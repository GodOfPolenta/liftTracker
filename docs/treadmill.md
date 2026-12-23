# Treadmill in the Android app

Contract version: **0.4** · Status: draft

How the app connects to a treadmill with the Bluetooth fitness machine service (FTMS),
records without buttons and holds a heart rate range with the incline (ADR 0018). The
rules live in `:core` as pure code with tests; the document it writes is the cardio
session of `data-model.md`.

## Connection

- The app remembers the last treadmill it connected to. Opening the treadmill screen looks
  for it and connects by itself; another one can be chosen from the list at any time.
- Leaving the screen drops the link unless a session is being recorded.
- While a session is being recorded the treadmill screen keeps the phone's display on, so the
  values and the button that stops the belt stay in reach. The power button still turns it off
  and the recording goes on.
- The web app offers the recording on the catalog's treadmill exercises and on the user's own
  exercises that have "treadmill" or "tapis" in their name or are logged by distance without a
  load. The button is on the exercise, without opening a set, and fills in its next set.

## Automatic recording

| Rule | Value |
| --- | --- |
| Start | The belt moves (speed at least 0.1 m/s) for 3 s, with no session waiting to be saved |
| End | The belt stands still for 180 s; the session ends at the last moment it moved, later rows are left out. A shorter stop stays inside the session |
| Not again | After a session the belt has to have been still once before another starts by itself, so stopping or discarding while walking does not start a new one |

Start and stop by hand stay possible. A finished session is kept as a draft until the user
saves or discards it.

## Heart rate source

The first one with a reading younger than 10 s, in this order:

1. `watch`: the watch app during a workout (`watch-protocol.md`, live message);
2. `strap`: any device with the standard Heart Rate service, the watch in strap mode
   included (`ble-protocol.md`). While the treadmill is connected and there is no `watch`
   reading, the app looks for one and takes the strongest found within 3 s;
3. `machine`: what the treadmill reports.

`hr_source` of the session is the source that gave most of its readings.

## Holding a heart rate range

Offered when the machine says it accepts a target incline. The user sets the range (low
and high, 80 to 200 bpm, at least 5 apart) and the highest incline allowed (default 6 %,
never above the machine's own maximum). It is off until turned on, and for each session
again. **The speed is never changed.**

One decision per second, from the mean of the fresh readings of the last 15 s (`now`) and
the same mean 30 s earlier (`trend` = difference). A step is 1 %, rounded to a multiple of
the machine's increment (at least one increment). Limits: from the machine's minimum, not
below 0 %, to the highest incline allowed.

| Condition | Action | Not before |
| --- | --- | --- |
| Incline above the highest allowed, and no command sent yet or the last one was above it too | Go to the highest allowed | – |
| `now` > high + 10 | Down 2 steps | 20 s after the last change |
| `now` > high and `trend` > −2 | Down 1 step | 30 s after the last change |
| `now` < low and `trend` < 2 | Up 1 step | 60 s after the last change, or after turning on |
| Otherwise | Nothing | – |

Without 30 s of history there is no `trend` and the incline is not raised.

It holds still, and says why, while the last reading is older than 10 s, the machine does
not report its incline or the belt is not moving; the times above start again afterwards.

**No heart rate for long.** The pulse may have gone past the high limit unseen. While the belt
moves and the control is on, counted from when the last reading stopped being fresh (or from
turning on, if there was none):

- after 30 s the phone warns once with sound and vibration, also with the screen off; once
  per silence;
- after 60 s, and every 60 s from then on, the incline goes down 1 step, but not below the
  incline the machine had when the control was turned on. So the control only takes back what it
  had added; with nothing added it sends nothing.

A silence is over after 30 s of fresh readings without a break: a lone reading in the middle does
not start the count again. Readings that do arrive are judged by the table above as usual.

It turns itself off, and says why, when:

- the incline reported 20 s or more after the last command differs from the commanded one by
  more than 0.5 % or half a step, whichever is larger: someone used the console. Before the
  first command, the incline reported 20 s after turning on takes the place of the commanded one;
- the machine refuses a command or does not answer within 5 s;
- the link drops, or the session ends.

Turning it off sends nothing: the incline stays where it is. A separate button stops the
belt (FTMS stop) whenever the machine is connected; it also turns the control off.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version |
| 0.2 | The display stays on while recording; offered on the user's own exercises logged by distance |
| 0.3 | Offered on the user's own exercises named after the treadmill, and on the exercise instead of inside its set |
| 0.4 | A long silence of the heart rate: a warning, then the control takes back what it had added |
