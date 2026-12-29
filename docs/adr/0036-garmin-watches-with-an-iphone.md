# 0036. Garmin watches with an iPhone, through the server

Date: 2026-12-29 · Status: Accepted, on trial

## Context

ADR 0033 connects a Garmin watch to an address inside the Android phone. An iPhone does not let an app listen while it is closed, and Garmin Connect
for iPhone carries only `https`. The address of a server must not be written in the watch app: each installation has its own, and there is one watch app.

| Option | Why not, or why |
| --- | --- |
| Garmin's library for iPhone apps | It could hand address and key to the watch. Closed, with terms that do not go with the AGPL, and the iPhone app has no third-party code (ADR 0010, ADR 0022) |
| Settings of the watch app in Garmin's phone apps | Only for apps installed from Garmin's store |
| A settings file copied with the app over the cable | Works, but each change needs the cable. Kept in mind if the next one fails on a real watch |
| **Garmin's sign-in, `makeOAuthRequest`** | Made for this: Garmin Connect opens a page on the phone and hands two values to the watch |

And for the workout itself:

| Option | Why not, or why |
| --- | --- |
| The rules of the workout on the server too | A second copy of what the page does, to be kept the same |
| **The server only keeps messages** | The page stays the owner, as with every other watch |

## Decision

- The watch asks the server with the same messages as the Android app; the server translates them and keeps them for the page (`docs/garmin.md`, "Through the server").
- The page that Garmin Connect opens is a static one on the project's site, the same for every installation. The person pastes there the line that liftTracker shows, with
  address and one-time code.
- The watch gets a token of its own, which opens only its own address and ends from *Devices*.
- The way inside the Android phone does not change. A phone without the Android app can use this one, whatever it is.

## Consequences

- It needs a server with `https` that the phone reaches from the gym. Without a server there is no Garmin watch on an iPhone.
- With the iPhone locked its page sleeps: sets confirmed on the watch reach the workout when the page is opened again. The watch does not need it to go on.
- The iPhone app does not change: a new page and a new server are enough.
- Whoever publishes this project elsewhere puts the address of their own copy of the page in `garmin/source/Link.mc`. Losing the site stops only new connections.
- Translating exists twice, in Kotlin and in Python. The same example files test both.
