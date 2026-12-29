# Workout on a Garmin watch

Contract version: **0.1** · Status: draft, never tried on a real watch

How the workout in progress reaches the Connect IQ app in `garmin/` and how sets confirmed there come back (ADR 0033). The rules are
those of `watch-protocol.md`: the web app owns the workout, the watch shows the last snapshot with its queue applied on top.
Only the transport and the form of the messages differ. **The web app knows nothing of it.** The Android app translates in both
directions, in `core/garmin`, so all that belongs to these watches is `garmin/`, `core/garmin`, `app/garmin` and this document.

## Transport

```text
watch ── Bluetooth ── Garmin Connect (phone) ── http://127.0.0.1:28761 ── liftTracker (phone)
```

- The Garmin Connect app carries the web requests of watch apps. For `127.0.0.1` it accepts plain `http`:
  so it is reported for its Android app, and it is still to be seen with this one. Garmin's simulator refuses it with `-1001` until "Use Device HTTPS Requirements" is off. No library of Garmin is in our app.
- The watch asks, the phone answers: the phone cannot start a message, and cannot open the app on the watch.
- The Android app listens on `127.0.0.1` only, so nothing outside the phone can reach it, and only while the option "Use a Garmin
  watch" is on. During a workout a foreground service keeps it alive.
- Every answer has a `Content-Length` and is not chunked, which Garmin Connect does not read.

| | |
| --- | --- |
| Request | `POST /garmin/1`, `Content-Type: application/json`, header `X-LiftTracker-Key` |
| Limits | Head 8 KiB, body 64 KiB, 5 s to send it, `Connection: close` |
| Refused with 400 | `Host` other than `127.0.0.1:28761`, any `Origin` header (a web page), a body that is not as below |
| 403 | The key is not allowed: see "Allowing a watch" |
| 404, 405, 413 | Another path, another method, too long |
| 503 | The page of the web app is not open, so nothing is known of a workout. The watch keeps what it has |

## Allowing a watch

At its first start the watch makes a random key of 32 hex digits and keeps it. It sends it with every request and shows it to nobody.

- An unknown key gets `403`. The watch then shows a code of four digits: the first 4 hex digits of the key as a number, modulo 10000, with zeros
  in front. The app shows the same code and asks whether to connect this watch.
- The question is on the settings page of the phone app, under the option. Another watch does not replace it while the first keeps asking; it goes away 60 s after the last request. A key that
  is missing or malformed gets `403` and no question.
- During a workout the code stands at the top, in place of heart rate and time, and the sets go on.
- "Connect" stores the key. One watch at a time: a new one replaces the old one. "Do not connect" forgets it until it asks again, 1 minute later at the earliest.
- Turning the option off forgets the watch.
- The id in `acks` and `heart_acks` is not the key, which must not end up in the data: it is the first 12 hex digits of the SHA-256 of its text.

## Request (watch → phone)

```json
{ "v": 1804289383, "b": 131, "e": [[13, "d", "0198…", "0198…", 1797955080, 22000, 8, -1]], "hw": "0198…", "h": [1797955075, 128, 1797955080, 131] }
```

| Field | Meaning |
| --- | --- |
| `v` | The `v` of the last answer the watch holds, `0` without one |
| `b` | Current heart rate; absent when there is none from the last 10 s |
| `e` | The events not yet acknowledged, oldest first, at most 20 per request: `[seq, type, workout, set, at, load, reps, held]`. `type` is `d` (`done`), `u` (`undo`) or `s` (`start`) |
| `hw`, `h` | Workout of the samples, and the samples not yet acknowledged, oldest first, at most 60 per request: time, bpm, time, bpm… |

Whole numbers only, because the watch's decimals have 32 bits: times are Unix seconds, loads thousandths of the unit shown (`22.5` is `22500`). `-1` is "none".

The phone turns `e` into one `lifttracker.watch-events/1`, `h` into one `lifttracker.watch-heart/1` and `b` into a
`lifttracker.watch-live/1`, and hands them on exactly as if a watch had sent them over Bluetooth.

## Answer (phone → watch)

`{ "v": 1804289383 }` when nothing changed since the `v` of the request. Otherwise everything:

```json
{
  "v": 1804289384, "a": 12, "h": 1797955070,
  "w": {
    "i": "0198…", "n": "Push", "r": 1797955200,
    "l": [[2000, 4000, 6000]],
    "x": [["Dumbbell bench press", 1, "kg per hand", "reps", 0, ""]],
    "s": [["0198…", 0, "2/4", "normal", "8-10", 20000, 10, 120, 0, 1, -1, -1]]
  }
}
```

| Field | Meaning |
| --- | --- |
| `v` | CRC-32 of the rest of the answer without its top bit, never `0` |
| `a`, `h` | `acks` and `heart_acks` of this watch, `0` when there is none |
| `w` | The workout; absent when none is in progress |
| `w.r` | End of the rest, or `-1` |
| `w.l` | Lists of loads |
| `w.x` | Exercises: name, flags (1 weighted, 2 no reps, 4 timed), load label, reps label, index into `l` or `-1`, group or `""` |
| `w.s` | Sets: id, index into `x`, label, type, target or `""`, load, reps, rest, done (0 or 1), flags (1 `reps_follow`, 2 `recording`), goal, start |

Dashes in the texts become `-`, which every font of these watches has. `speed` is left out: the speed of the pushes is not measured here.

## Watch

- **When it asks:** at once after an event; 2 s after an answer that left events in the queue; otherwise every 5 s during a workout and every 10 s without one.
  After a failure 5, 10, 20, then every 30 s, and at once when something is confirmed. One request at a time; one without an answer for 30 s is given up.
- **Storage:** key, last answer, queue and heart rate are stored; the queue before it is sent. The app can be closed and opened again, without the phone too.
- **Abandoned workout:** a stored workout without phone and taps for 3 hours is not shown until the phone answers.
- **Heart rate:** the mean of every 5 s, as in `watch-protocol.md`, rounded to whole beats. Up to 1 hour of samples waits on the watch, of one workout only.
- **Loads and reps** change by one step: the next load of the list, or 2.5 without a list; one rep. A number that is not set starts from
  the first load and from 10 reps.
- Everything happens while the app is open. Closed, it neither vibrates nor measures.

| | Watch with five buttons | Touch |
| --- | --- | --- |
| Confirm, start, stop, undo | START | the button at the bottom |
| Change the chosen number | UP, DOWN | the arrows above and below it, or a swipe up or down |
| Choose load or reps | BACK | a tap on the number |
| "Stop the recording?" | UP stops, START goes on | the two buttons |
| Menu: undo the last set, close | hold UP | hold the screen |

During a workout BACK does not close the app, so that a press too many does not end it: with one number or none it does nothing.
Without a workout it closes the app. Watches with touch and without UP and DOWN close with BACK, as all their apps do.

The look is that of `design.md`, with the fonts of the system. Screens of 64 colours get the nearest of theirs, and white on grey for
"Undo" and "Cancel", because their light red cannot be read there. What differs from the other watches, because it is used by keys: a frame around the number that UP and DOWN change, and a short arc beside START while there is no rest. During a rest the planned
reps make room for a larger countdown. Confirming vibrates once, undoing twice, the end of a rest long.

## Not here

The beep at the end of a rest (`rest_beep`), opening by itself, a dimmed screen of its own, the speed of pushes, the iPhone, black-and-white watches, and the watches that give an
app 128 KB or less.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version |
