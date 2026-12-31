# Workout on a Garmin watch

Contract version: **0.4** · Status: draft, never tried on a real watch

How the workout in progress reaches the Connect IQ app in `garmin/` and how sets confirmed there come back (ADR 0033, ADR 0036, ADR 0043). The rules are
those of `watch-protocol.md`: the web app owns the workout, the watch shows the last snapshot with its queue applied on top.
Only the transport and the form of the messages differ. There is **one watch app** and two ways, which the watch chooses by how it was connected:

| Way | For | Who translates to and from `watch-protocol.md` |
| --- | --- | --- |
| Inside the phone | Whoever has the Android app | The Android app, in `core/garmin`. The web app knows nothing of it |
| Through the server | iPhone, or a browser on any phone | The server, in `garmin.py`. The page and the watch meet there: "Through the server" |

Request, answer and behaviour of the watch are the same in both; what follows is about the first way until that section.

## Transport

```text
watch ── Bluetooth ── Garmin Connect (phone) ── http://127.0.0.1:28761 ── liftTracker (phone)
```

- The Garmin Connect app carries the web requests of watch apps. For `127.0.0.1` it accepts plain `http`:
  so it is reported for its Android app, and it is still to be seen with this one. Garmin's simulator refuses it with `-1001` until "Use Device HTTPS Requirements" is off. No library of Garmin is in our app.
- The watch asks, the phone answers: the phone cannot start a message, and cannot open the app on the watch.
- The Android app listens on `127.0.0.1` only, so nothing outside the phone can reach it, and only while the option "Use a Garmin
  watch" is on.
- **As long as the option is on, a foreground service keeps the app answering,** with or without a workout. Without it Android freezes the app
  a few seconds after others came in front of it: the connection is still accepted, but nobody answers, and the first link never
  happens. The service shows a silent notification. If Android ends it, it usually starts it again; after a restart of the phone, or a forced stop, liftTracker has to be opened once.
- While a watch asks to connect, a tap on that notification opens the page with the question.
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
{ "v": 1804289383, "b": 131, "e": [[13, "d", "0198…", "0198…", 1797955080, 22000, 8, -1]], "hw": "0198…", "h": [1797955075, 128, 1797955080, 131], "r": "1797955000000", "u": "1797955000000" }
```

| Field | Meaning |
| --- | --- |
| `v` | The `v` of the last answer the watch holds, `0` without one |
| `b` | Current heart rate; absent when there is none from the last 10 s |
| `e` | The events not yet acknowledged, oldest first, at most 20 per request: `[seq, type, workout, set, at, load, reps, held]`. `type` is `d` (`done`), `u` (`undo`), `s` (`start`), `b` (`begin`) or `e` (`end`). A `begin` has the prepared workout's id in place of the set, and a ninth value, the list of the new set ids; an `end` has `""` in place of the set |
| `hw`, `h` | Workout of the samples, and the samples not yet acknowledged, oldest first, at most 60 per request: time, bpm, time, bpm… |
| `r`, `u`, `g` | "Routines": the last list received, the list in use, the number of a routine that is missing. Absent from a watch that does not know them |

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
| `w.b` | When the workout began, moved forward by its pauses; absent when it is not known |
| `w.e` | `1` when the watch may finish the workout (`can_end`); absent otherwise |
| `w.r` | End of the rest, or `-1` |
| `w.l` | Lists of loads |
| `w.x` | Exercises: name, flags (1 weighted, 2 no reps, 4 timed, 8 cardio), load label, reps label, index into `l` or `-1`, group or `""`; only for cardio also the distance label and its metres (whole, `1609` for a mile) |
| `w.s` | Sets: id, index into `x`, label, type, target or `""`, load, reps, rest, done (0 or 1), flags (1 `reps_follow`, 2 `recording`), goal, start; only for cardio also the goal in metres and the metres covered, `-1` when there is none |

Dashes in the texts become `-`, which every font of these watches has. `speed` is left out: the speed of the pushes is not measured here.

`q` and `t` may stand beside `v` too: see "Through the server". So may `r` and `g`: they do not count for `v`.

## Routines

The watch keeps the routines and can start and finish one, with or without the phone: "Routines on the watch" and "Starting on the watch" of
`watch-protocol.md`, whose rules hold here. The whole message is too much for one answer, so it comes in pieces: a short list, and each
routine by itself, only when it is new or changed.

```json
{
  "v": 1804289384,
  "r": {
    "m": "1797955000000",
    "i": [["0198…", 912345678, "Push", "6 exercises, about 55 min"]],
    "d": [["2026-12-30", [[0, "Planned for today"]]], ["2026-12-31", [[0, "Next"]]]]
  },
  "g": [912345678, { "n": "Push", "l": [], "x": [], "s": [["0", 0, "1/3", "normal", "8-10", 20000, 10, 120, 0, 1, -1, -1]] }]
}
```

| Field | Meaning |
| --- | --- |
| `r.m` | `made_ms` of the list, as text: it does not fit in 32 bits |
| `r.i` | Per routine: id of the prepared workout, number, name, `about`. The number is the CRC-32 of its text in `g`, without the top bit, never `0` |
| `r.d` | `days`, in order of date: date and, in the order of that day, index into `r.i` and line |
| `g` | A routine: its number and `n`, `l`, `x`, `s` as in `w`. The ids of its sets are `0`, `1`, `2`…, one per set, with the part after the colon where there is one: so the same routine has the same number in every list |

- The answer has `r` when no workout is in progress and the list is not the one the request names in `r`; an empty `r.i` when there are no routines. It has `g` when the
  request asks for a number of the current list, and no workout is in progress.
- The watch asks for the routines it does not have, one per request, without pauses. Only when all are there does the new list take the place of the one in use, so what is on the
  screen is always whole. A list also waits while a `begin` has not left the watch.
- `u` becomes `routines` of the events message: the phone hands it on when it changes, also without events. The server keeps the prepared workouts of that list and of the latest 20.
- A routine whose text is longer than 12,000 bytes is left out, and so is one that does not fit in 48,000 bytes with those before it: it is what these watches can keep.

`begin` on the watch copies the stored routine: a new id for the workout and for each set, the same one for the entries that differ only after the colon.

## Through the server

```text
watch ── Bluetooth ── Garmin Connect (iPhone) ── https://<server>/garmin/1 ── server ── page of liftTracker
```

An iPhone app cannot listen inside the phone while it is closed, and Garmin Connect carries only `https` there. So the server keeps the last
snapshot of the page for the watch, and what the watch sends for the page. It applies nothing: the page still owns the workout.
It needs a server with an `https` address that the phone reaches. Garmin Connect must be running, at least in the background.

### The first start

Without a server, a routine or a workout, and until the Android app has answered once, the watch asks "Which phone?":

- **Android** (UP): what to turn on in the app, without a button; after a minute also the number of the last error, 0 when nothing has answered. The choice is kept, and BACK returns to the question.
- **iPhone** (START): the page below.

The watch asks the Android app from the first second, whatever is chosen, every 5 s while it is being connected. The code of `403` takes the place of
the question, of the instructions and of a sign-in in progress. After an answer of the Android app the question does not come back; the menu has the iPhone.

### Connecting

No address is written in the watch app. It is asked for on the phone, on a page that Garmin Connect opens:

1. In liftTracker, *Settings > Devices > Connect a Garmin watch* asks for a pairing code (`api.md`, "Access") and shows one line to copy:
   `https://<server> <code>`.
2. On the watch, "iPhone", the answer of START to "Which phone?" ("The first start"), or "Use with an iPhone" in the menu, starts Garmin's sign-in (`makeOAuthRequest`) on a page of the project, `https://polentalabs.github.io/liftTracker/garmin/`.
   It is a file without a server behind it (`web/demo/garmin/`). It takes that line and sends a form to the server it names; nobody else sees it.
   It says where the line is. On an Android phone it first gives the steps for the Android app, which has no line to copy; "I use liftTracker in the browser" shows the field.
3. `POST /garmin/connect`, `application/x-www-form-urlencoded`, fields `address` and `code`. The server uses the code up and answers `303` to
   `https://localhost/?address=<host, port and path>&key=<token>`. Garmin Connect recognises that address, does not open it, and hands the two values to the watch.
   A wrong code gets a page that says so, in Italian or English, with a link back. `429` as for the other codes.

The phone does not tell the watch that the page was closed: after 15 s the watch offers to open it again, after 3 minutes it goes back to its first screen, and BACK does so at once.
When the sign-in ends without the two values, as with a server that is not liftTracker, the watch says "Not connected" and offers to try again.

The `address` goes back as it came, without `https://`, and only with letters, digits, `.`, `-`, `_`, `:`, `/`, so that nothing in it needs to be decoded.

The token has `actor` `watch`. It opens `/garmin/1` and nothing else, it is listed in *Devices* as "Garmin" and ends there.
A watch follows one server: connecting it again replaces address and key. "Use the Android app" in its menu forgets them.

### Requests of the watch

`POST /garmin/1` as above, with the token in `X-LiftTracker-Key`. `400` for a body that is not as above, `403` when the token is unknown or ended:
the watch then says to connect again. `b` is not used. An answer has two more fields, always, beside `v`:

| Field | Meaning |
| --- | --- |
| `q` | The highest `seq` the server has stored of this watch. The watch keeps those events in its queue until `a`, but does not send them again |
| `t` | Time of the last heart rate sample the server has stored. The watch lets go of the samples up to it |

`a` and `h` remain the acknowledgements of the page: the highest any page of the person gave. Without a page that ever published a workout, or 12 hours after the last time, or when the
workout is among the finished ones, there is no `w`.

### Requests of the page

`GET` and `PUT /api/v1/watch-workout/{workout id}`, by a device of the person. The id is `none` for a page without a workout in progress.

- `PUT` carries the snapshot of `watch-protocol.md`. One with a workout becomes the one the watch sees. One without (`"workout": null`) takes away that
  workout only. In both cases the messages its `acks` and `heart_acks` cover are deleted.
- Both answer `{"connected": bool, "messages": [...], "routines": 1797955000000, "prepared": [...]}`: whether the person has such a watch, what it sent for that workout, not yet
  acknowledged, as `lifttracker.watch-events/1` and `lifttracker.watch-heart/1`, and the `made_ms` of the list the server has, or `null`.
- With `?begun=true` the messages of workouts started on the watch come too, and `prepared` has the workouts they were made from. Only a page on a phone asks for them:
  one left open on a computer would take the workout away from the phone.
- `PUT /api/v1/watch-routines` carries `{"list": <the message of watch-protocol.md>, "workouts": [<the prepared workouts>]}`, when a page on a phone has made a list the server
  does not have. The latest one goes to the watch. When a `begin` arrives, the server keeps the workout it was made from beside it: whichever
  page takes it can make the workout, also in another browser.
- The page asks every 4 s while it is visible and a workout is in progress, at once when it comes back, and for 3 minutes after the workout ended. On a phone, without a workout, every 15 s.
  Not connected, it asks again only when it comes back or a workout starts.
- With the phone locked the page sleeps. The watch goes on by itself, with its queue over the last snapshot; the sets reach the workout when the page wakes.
- What the server keeps for a page goes away after 90 days.

## Watch

- **When it asks:** at once after an event; 2 s after an answer that left events in the queue; otherwise every 5 s during a workout and every 10 s without one.
  After a failure 5, 10, 20, then every 30 s, and at once when something is confirmed. One request at a time; one without an answer for 30 s is given up.
- **Storage:** key, address and token of the server, last answer, queue, heart rate, routines and the workout started here are stored; the queue before it is sent. The app can be closed and opened again, without the phone too.
- **Abandoned workout:** a stored workout without phone and taps for 3 hours is not shown until the phone answers.
- **Heart rate:** the mean of every 5 s, as in `watch-protocol.md`, rounded to whole beats. Up to 2 hours of samples wait on the watch, of one workout only.
- **Loads and reps** change by one step: the next load of the list, or 2.5 without a list; one rep. A number that is not set starts from
  the first load and from 10 reps.
- **Without a workout** it shows the next routine: the line on why, its name, its length, "Start". The others follow one at a time, in the order of the day.
- **Finishing** is in the menu, and asks first; with every set done it is the button. Then the watch says that the workout is saved, until the phone has it and for four seconds at least. Not when the answer has no `w.e`: the workout
  is finished on the phone.
- **Exercises** in the menu opens the list of the workout (`watch-protocol.md`). UP and DOWN, or a swipe, scroll it; START, BACK or a swipe to the right go back to the set, and confirm nothing. It
  goes back by itself when the rest ends. The next exercise stands in the line of the group: "A1 · then A2 Pull-up", without "A1" when there is no room.
- How to open the menu stands at the top for the first 6 s of a workout, until the person has opened it once.
- Everything happens while the app is open. Closed, it neither vibrates nor measures.

| | Watch with five buttons | Touch |
| --- | --- | --- |
| Confirm, start, stop, undo | START | the button at the bottom |
| Change the chosen number | UP, DOWN | the arrows above and below it, or a swipe up or down |
| Choose load or reps | BACK | a tap on the number |
| "Stop the recording?", "Finish the workout?" | UP does it, START goes on | the two buttons |
| Next and previous routine | DOWN, UP | a swipe up or down |
| Start a routine, close "Saved" | START | the button at the bottom |
| List of the exercises: scroll, go back | UP and DOWN, START or BACK | a swipe up or down, a tap at the bottom |
| Menu: undo the last set, exercises, finish, connect, close | hold UP | hold the screen |
| "Which phone?" | UP for Android, START for iPhone | the two buttons |
| "Connect", "Try again" without a workout | START | the button at the bottom |

During a workout BACK does not close the app, so that a press too many does not end it: with one number or none it does nothing.
Without a workout it leaves the connecting, goes back from the instructions for Android to the question, goes back to the first routine, or closes the app. Watches with touch and without UP and DOWN close with BACK, as all their apps do.

The look is that of `design.md`, with the fonts of the system. Screens of 64 colours get the nearest of theirs, and white on grey for
"Undo" and "Cancel", because their light red cannot be read there. What differs from the other watches, because it is used by keys: a frame around the number that UP and DOWN change, and a short arc beside START while there is no rest. During a rest the planned
reps make room for a larger countdown. Confirming vibrates once, undoing twice, the end of a rest long.

## Not here

The beep at the end of a rest (`rest_beep`), opening by itself, a dimmed screen of its own, the speed of pushes, the iPhone without a server, black-and-white watches, and the watches that give an
app 128 KB or less.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version |
| 0.2 | Through the server, for the iPhone: `q`, `t`, connecting with a page |
| 0.3 | Routines on the watch: `r`, `u`, `g`, `begin` and `end`, `w.b`, `w.e`; `watch-routines` and `begun` for the page. A watch or a phone of before goes on as it did |
| 0.4 | Cardio: flag 8, two more values in its exercises and sets. A watch of before does not read them |
