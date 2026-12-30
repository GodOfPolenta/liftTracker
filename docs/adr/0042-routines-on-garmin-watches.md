# 0042. Routines on Garmin watches

Date: 2026-12-30 · Status: Accepted, on trial

## Context

ADR 0041 lets a watch start and finish a workout without the phone: the web app sends every routine as the workout it would be now. On Wear OS the whole message
goes over in one piece. A Garmin watch gets its data through Garmin Connect, in small answers, with whole numbers of 32 bits, and keeps some tens of kilobytes per stored value.
With an iPhone the messages stop on the server until a page is open.

| Option | Why not, or why |
| --- | --- |
| The whole message in one answer | Too long for some people's routines, and sent again after every workout |
| **A short list, and each routine by itself when its content changed** | Each answer stays small. After a workout only one or two routines differ |
| Choosing the routine from a list, as on Wear OS | Two screens more. With UP and DOWN on the side, one routine per screen is quicker |
| Ending with BACK, as with the swipe on Wear OS | BACK moves between load and reps here, and is pressed at every set. The menu is safer |
| Any page of the person makes the workout begun on the watch | A page only knows the workouts it prepared itself. So the server keeps the prepared one beside the `begin` |

## Decision

- The phone, or the server, cuts the message into a list and routines with a number made from their content (`docs/garmin.md`, "Routines").
- The watch changes list only when it has every routine of the new one.
- Only a page on a phone takes a workout begun on the watch.

## Consequences

- The cutting exists twice, in Kotlin and in Python, tested on the same example files.
- Sending happens only while the watch app is open: a workout finished without the phone arrives the next time both are open.
- Very long lists of routines are cut to what the watch can keep.
