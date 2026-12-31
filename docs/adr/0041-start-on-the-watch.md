# 0041. Starting and finishing a workout on the watch

Date: 2026-12-30 · Status: Accepted, to be tried on a real watch

## Context

Opened by hand, the watch app could only say "Start the workout on your phone" (ADR 0017). People want to start from the wrist, also with the phone
in another room, switched off or with its app closed. The rules that turn a routine into a workout (loads of the gym, warm-ups, last
performance, order of supersets) are in the web app, and the page lives only while the phone app is open.

## Considered

| Option | Why not, or why |
| --- | --- |
| The watch asks the phone to start | With the phone app closed nothing answers. Waking it needs Google Play services or a permanent scan, and the page may not run behind a locked screen |
| The training rules on the watch too | A third copy of them, in Kotlin and then in Swift, that changes with every rule |
| **The web app prepares the workouts in advance** | The watch stores ready workouts and shows them as it shows a snapshot. It works the same with and without the phone |

## Decision

- **The web app sends every routine as the workout it would be if it started now** (`watch-protocol.md`, "Routines on the watch"). The watch gives a copy new ids and queues
  `begin`, then the usual events, then `end`.
- **The web app stays the only owner** (ADR 0017): it makes the real workout from its own copy when the events arrive.
- **One mechanism, not two**: the start never waits for the phone, even when it is connected.
- **One workout in progress.** The one started last wins, the other is closed with what was done in it. Nothing done is lost.
- The phone app also connects while it is on the screen without a workout, to exchange routines and events.

## Consequences

- Loads and order on the watch are those of the last time the phone app was open near it.
- A workout started on the watch with the phone app closed appears on the phone when the app is opened. Until then no rest notification, no
  treadmill, no home automation.
- The events of the home automations are sent only when `begin` or `end` arrives within 10 minutes.
- Data of the phone app deleted between the start and the return of the watch: the prepared workout is gone, and that workout with it.
- The Apple Watch follows with the same messages over its own transport (`docs/ios.md`). Garmin has its own messages and little memory: later, if at all.
