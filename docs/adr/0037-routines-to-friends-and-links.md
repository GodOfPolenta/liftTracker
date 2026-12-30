# 0037. Routines sent to friends, and links that hold a routine

Date: 2026-12-30 · Status: Accepted

## Context

People who train together want to give each other a routine: to try it once, to keep it, or to change it and send it back. Some are friends on
the same server, some on another one (ADR 0026), and some have no account anywhere.

| Option for who has no account | Why not, or why |
| --- | --- |
| The routine stays on the sender's server, the link points there | A server at home is closed, and would have to be opened to anybody |
| A public place that keeps routines | Something to run, to moderate, and to delete from |
| **The link holds the routine** | Works with any server or none; the public page only reads it. A long routine makes a large code |

## Decision

1. **A link or QR code holds the whole routine**, after the `#` of the public page, so no server receives it. Digits and compression keep the code
   readable; when it is still too large the notes stay out of the code, never out of the link.
2. **Between friends it waits on the server of who receives it**, until they answer. The server at home still opens every connection, and may now
   also send a routine to a friend there and read what waits (ADR 0026, points 1 and 6): both only when the person has the copies on.
   What it reads there does not enter the database until the person takes it.
3. **The loads and days of the sender never travel.** The app of who receives works the loads out from their own history. With somebody else's loads a
   routine is useless at best.
4. **What arrives is built again from known values**, never saved as it came, and nothing is saved before the person says so.
5. **An assistant writes, the person sends.** A routine for a friend is always a proposal, whatever the assistant may otherwise do alone.
   Loads it estimates for exercises the friend never did are the one exception to point 3, and are marked.
6. **The two phone apps open `lifttracker://routine/<data>`.** Opening the `https` link straight in the app needs two files at the root of the
   domain, which is another repository: later.

## Consequences

- Who has the link can read the routine, for ever: it cannot be called back.
- The link depends on the public page. The app also reads the link when it is pasted, without that page.
- The form of the data has a version, because links live longer than apps.
- Another assistant may read what a friend shares with the person it works for. The choice to share says so.
  From backend 0.71 it may read it also to compare the two, when the person asks: the same data, and the choice to share says this too.
- No notifications: the routine is there when the app is opened.
