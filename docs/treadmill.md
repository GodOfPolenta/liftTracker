# Treadmill in the Android app

Contract version: **0.9** · Status: draft

How the app connects to a treadmill with the Bluetooth fitness machine service (FTMS),
records without buttons and holds a heart rate range with the incline (ADR 0018). The
rules live in `:core` as pure code with tests; the document it writes is the cardio
session of `data-model.md`.

Bikes, ellipticals, rowers and stair climbers share this screen and this recording: `cardio-machines.md`.

The iPhone app follows the same rules, ported to `ios/Core` with the same tests (`ios.md`).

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
- While a set is being recorded the web app leads back to this screen from the bottom of its pages (`design.md`), always for that same set.

- Opening the screen, the belt starting and the belt standing still at the end are also events for
  home automations (`automations.md`), for example to switch the treadmill's power. They only go
  out: no automation can start the belt.

## Automatic recording

| Rule | Value |
| --- | --- |
| Start | The belt moves (speed at least 0.1 m/s) for 3 s, with no session waiting to be saved |
| End | The belt stands still for 180 s; the session ends at the last moment it moved, later rows are left out. A shorter stop stays inside the session |
| Not again | After a session the belt has to have been still once before another starts by itself, so stopping or discarding while walking does not start a new one |

Start and stop by hand stay possible. A finished session is kept as a draft until the user
saves or discards it.

## One press to start

On a connected treadmill whose belt is still, the main button of the treadmill screen starts
the belt (FTMS start or resume); the recording then begins by itself with the belt.

- A countdown of 5 s is shown first, with a button that cancels it. Leaving the screen, putting the
  app in the background, losing the link or a belt that starts moving cancels it too.
- Once the start has been sent, leaving the screen keeps the link: the belt is about to move and is recorded.
- Only a press on that screen starts the belt: never the watch, the web page, a notification or
  opening the screen.
- The machine chooses the speed it starts with: the app sends none.
- When the machine refuses, does not answer in 5 s or is still not moving 15 s later, the app says
  to start the belt from its console. The recording begins by itself all the same.
- With the belt already moving nothing is sent: the recording begins as described above. A
  second, smaller action records without starting the belt.

## One press to end

One press stops the belt (FTMS stop, the machine slows down by itself), ends the session at the
moment of the press, and saves it without asking. If the session belongs to a set of the workout, the set is
filled in and ticked as well (`app-host.md`).

| Where | When it happens |
| --- | --- |
| The main button of the treadmill screen, the button of the recording notification | At once |
| The set ticked on the watch, or on the phone; the workout finished on the phone | 5 s later, unless the set is unticked meanwhile: the watch offers "Undo" for 4 s |

- On the watch the check mark asks first, as it is easily touched by accident while walking (`watch-protocol.md`, "A set being
  recorded on a machine").
- Ticking counts only for the set the running session was opened for. Every other set never
  touches the belt. A tick from the watch also counts only when it was made less than 30 s ago:
  one that arrives late ticks the set and leaves belt and recording alone.
- With the belt already still no stop is sent.
- The app never says that the belt has stopped because it asked: when there is no link, the
  machine refuses or does not answer, or the belt has not come to a stop 15 s after the answer,
  the phone warns with sound and vibration to use the console or the safety key. The session is
  saved in any case. The link is kept until then, also when the screen has been left.
- A smaller action on the screen ends only the recording, with the summary to confirm, and "Stop the belt" stops
  only the belt. A session that ends by itself still waits for the confirmation.
- "Stop the belt" ignores taps in the first half second after it appears: it stands where the tap that opened the screen was, and a double
  tap would stop a moving belt.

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
and high, 80 to 200 bpm, at least 5 apart) and the highest incline allowed (default 3 %,
never above the machine's own maximum). It is off until turned on, and for each session
again. **The speed is never changed.**

The app proposes 100 to 115 bpm and at most 3 % at first, only to start from: it does not know the age, and the right range
depends on age, fitness and goal. With the usual estimate of the highest heart rate (208 − 0.7 × age, which is off by about 10 bpm
either way) that is light at 20 and, on average, at the top of moderate at 80; the 115 to 135 bpm of earlier versions was vigorous
from about 50. A range too low only keeps the belt flat, one too high makes people climb.

Whoever has never changed nor confirmed the two values is asked, the first time they turn it on, whether the range is right for
them, with a way to tell: while walking they should be able to talk easily. "Change it" turns nothing on. Changing only the highest
incline does not count as choosing. Values chosen before stay as they are.

One decision per second, from the mean of the fresh readings of the last 15 s (`now`) and
the same mean 30 s earlier (`trend` = difference). A step is 1 %, rounded to a multiple of
the machine's increment (at least one increment). Limits: from the machine's minimum, not
below 0 %, to the highest incline allowed.

| Condition | Action | Not before |
| --- | --- | --- |
| Incline above the highest allowed, and no command sent yet or the last one was above it too | Go to the highest allowed | – |
| `now` > high + 10 | Down 2 steps | 20 s after the last change |
| `now` > high and `trend` > −2 | Down 1 step | 30 s after the last change |
| `now` < low for 15 s in a row and `trend` < 2, and the reading is not in doubt (below) | Up 1 step | 60 s after the last change, or after turning on |
| Otherwise | Nothing | – |

Without 30 s of history there is no `trend` and the incline is not raised.

**Reading in doubt.** A sensor on the wrist can suddenly read far too low while the pulse stays high; raising
the incline then would be the wrong way. The 15 s below low let such a fall show itself before anything is sent. So the incline is not raised, and the app says why:

- while `now` is more than 30 bpm below low;
- after a sudden fall: `now` is more than 15 bpm below its highest value in the last 60 s of
  readings, on a belt that has not become easier. This lasts until `now` is back within 10 bpm of that value, the belt
  has been still, or the control is turned off and on again. Times without readings do not count, so a value that comes back much
  lower after a gap is a fall too. `now` is used here once it holds 10 s of readings.

A belt has become easier when its speed went down by 0.1 m/s or more, or its incline by 0.5 % or
more, whoever did it: the pulse then falls for real, so for 120 s no fall is looked for and the incline is
not raised, and the 60 s begin again after them. Lowering is never held back by any of this. The numbers are
a judgement, not measured.

It holds still, and says why, while the last reading is older than 10 s, the machine does
not report its incline or the belt is not moving; the times above start again afterwards. It turns itself off, and says why, when:

- the incline reported 20 s or more after the last command differs from the commanded one by
  more than 0.5 % or half a step, whichever is larger: someone used the console. Before the
  first command, the incline reported 20 s after turning on takes the place of the commanded one;
- the machine refuses a command or does not answer within 5 s;
- the link drops, or the session ends.

Turning it off sends nothing: the incline stays where it is. A separate red button stops the
belt (FTMS stop) whenever the machine is connected; it also turns the control off.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version |
| 0.2 | The display stays on while recording; offered on the user's own exercises logged by distance |
| 0.3 | Offered on the user's own exercises named after the treadmill, and on the exercise instead of inside its set |
| 0.4 | One press starts the belt after a countdown, and one press, also on the watch, stops it, ends the session and saves it |
| 0.5 | The incline is not raised on a heart rate that fell all at once or is far below the range |
| 0.6 | Events for home automations |
| 0.7 | The watch asks before ending the session |
| 0.8 | The first time, the app asks whether the heart rate range is right for the person. It proposes 100 to 115 bpm and at most 3 % (they were 115 to 135 and 6 %) |
| 0.9 | The way back to a running session from the web app; "Stop the belt" ignores the second tap of a double one |
