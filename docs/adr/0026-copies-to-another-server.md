# 0026. Copies to another server, and looking at the friends there

Date: 2026-12-26 · Status: Accepted

## Context

Someone who keeps their data on a server at home may also want friends to see their workouts, on a server
the friends can reach. Moving to that server would put health data there too; opening the one at home would
let the friends' side reach it.

| Option | Why not, or why |
| --- | --- |
| One server for everybody | Simplest, and still possible (ADR 0025). Health data and home devices end up on the server others reach |
| The two servers read each other | The one at home must be reachable, and holds keys for others |
| Save a file here, load it there | Never up to date |
| **The server at home sends copies out** | It stays closed; the other one gets only what friends may see |

## Decision

1. **The server at home opens every connection**, to send copies and to read. The other one has no key and no address
   to come back with. Copies go one way: nothing over there changes the data at home.
   (2026-12-30: it also sends a routine to a friend there, and reads the routines that wait for the person. ADR 0037.)
2. **Off by default, and the address comes from whoever runs the server** (`LIFTTRACKER_COPY_URL`), as in
   ADR 0023: a server that called addresses typed in by its users could be used to reach its own network.
   Redirects are not followed. `https://` is required.
3. **Each person decides for themselves**, with a pairing code of their profile on the other server. There is
   no new way to get in: over there the copies are one more device, which can be disconnected.
4. **The friend level, always.** Workouts with their heart rate, routines and what they need: own exercises and
   gyms. Health data, measurements and how one felt have no path in the code, not a setting.
   Notes and heart rate are copied, and whether friends see them is chosen on the other server (2026-12-30).
5. **The original wins later, not at once.** The newest `updated_at` stays, as in every other sync. Changes
   made over there are not brought back.
6. **Looking comes with the copies.** While they are on, the app at home shows the friends of the other server like
   those of its own, and only to look. Without copies there is no link at all, so nobody looks without being seen.
   The server at home passes the requests on, so the app needs no second address and no second key.
7. **What comes back is not trusted:** only the answers to a friend's requests, only JSON, with a limit on size, never
   written into the database at home. On the device it stays apart and is deleted on the way out, as in ADR 0025.
8. A profile that sends copies takes none, so that two servers cannot send each other the same document for ever.

## Consequences

- The server at home holds a key to the person's profile on the other one. It is not in the export and is deleted
  when the person stops or leaves.
- Stopping does not delete what was copied: the person does that over there.
- The other server sees when someone looks at a friend, and how often.
- One other server for the whole installation. More would need a list, when someone asks for it.
