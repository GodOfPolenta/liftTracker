# 0017. Logging sets from the watch

Date: 2026-12-22 · Status: Accepted

## Context

During a workout the athlete wants to confirm a set from the wrist: adjust weight and
reps by turning the numbers, tap a check mark, put the phone away. The workout in
progress lives in the web app (ADR 0015, 0016), which on Android runs inside our app and
is stored only on the phone until it is finished. The watch must keep working when the
phone is out of range, and nothing logged on it may be lost or counted twice.

Ways to connect the two that were considered:

| Option | Why not, or why |
| --- | --- |
| Wearable Data Layer API | Simple and well supported, but part of Google Play services, proprietary (ADR 0010) |
| Watch talks to the backend over Wi-Fi | A second writer of the same workout, a token to type on the watch, useless away from the server's network |
| Actions on the phone's notification, mirrored to the watch | No code on the watch, but no way to change weight and reps |
| Bluetooth classic socket to the paired phone | No scanning, but untested on the target watch |
| **BLE, watch as peripheral** | Same roles as ADR 0013, already used between these two devices, open |

## Decision

- **ADR 0013 still holds**: BLE, watch as peripheral, phone as central, no Google Play
  services. The workout has its own GATT service, separate from the sensor and the heart
  rate monitor (`watch-protocol.md`).
- **The web app stays the only owner of the workout.** It publishes a snapshot made for
  display: sets in the order they are done, loads the gym can make, labels already in
  the user's language. The watch does not know load modes, units or superset rules, so
  those can change without a new watch app.
- **The watch sends events, not documents**: "set X done with this load and these reps
  at this time" and "set X not done". It keeps them in a queue on its own storage until
  a snapshot says they were applied. What it shows is always the last snapshot plus its
  own queue. With the whole workout on the wrist, it works to the end without the phone.
- **The Android app only carries messages.** It keeps no copy to reconcile.
- **Nothing depends on the wrist or the hand**: the two numbers are side by side and the
  check mark is in the middle at the bottom, reachable with either hand.
- Optional, like every sensor: off until the user turns it on in the Android app.

## Consequences

- A workout is started and finished on the phone; the watch covers what happens between. (From 2026-12-30 also on the watch: ADR 0041.)
- While a workout runs with the watch turned on, the phone keeps a foreground service,
  so the page in the web view stays alive with the screen off.
- If the system closes the page, sets logged on the watch arrive when it is opened again.
- Whoever is within Bluetooth range could read or send sets, as with the sensors: the
  link carries no account data and no token.
- Not available with the web app on iOS, where a page cannot use Bluetooth.
- Two small AndroidX libraries on the watch (`androidx.wear:wear`,
  `androidx.wear:wear-ongoing`, Apache-2.0) keep the workout on screen and one tap away
  from the watch face.

## Amended 2026-12-24: the watch waits for the phone

The watch app used to stop after 10 minutes without a workout, so it had to be opened by hand before each one.
It now keeps its service on and advertises in low power mode, and opens by itself. Considered instead: the watch
scanning for the phone, which costs it more battery than advertising and needs one more permission; the Data
Layer, proprietary as above. The price is a silent notification that stays on the watch; a switch turns it off.

From 2026-12-30 the phone also asks the watch to open, through Google Play services: ADR 0040.
