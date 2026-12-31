# 0025. Groups, friends and coaches on one server

Date: 2026-12-26 · Status: Accepted, extended by [0038](0038-coach-by-invitation.md)

## Context

One server may hold people who have nothing to do with each other: a couple who share a gym at home, three
friends of another gym, the clients of a personal trainer. Until now a shared gym was seen by everyone on the
server. Friends would like to see each other's workouts, and in many of these cases one person writes the
routines of the others, by hand or with an assistant, which was possible only by handing over a token with
every right.

## Decision

1. **Groups, many to many.** A person can be in several groups and shares a gym with the groups they choose. A
   server that is upgraded becomes a single group, so nothing changes at home. There is one app and one image
   for every case.
2. **A group alone shows nothing**, not even who is in it. Clients of the same trainer do not find out about
   each other.
3. **Two levels of sharing**, each turned on by the person whose data it is, and off again whenever they like.
   A *friend* sees workouts, their heart rate and routines. A *coach* also sees health data and writes the
   routines. Two levels everyone can name were preferred to a list of permissions.
   (2026-12-30: each person also chooses whether friends see heart rate, routine notes and session notes; the last are
   off at first. `../api.md`, "Groups".)
4. **Friends see each other, or neither sees the other.** So nobody can look without being seen, and the list of
   one's friends is exactly the list of who is looking.
5. **A group has at most one coach**, chosen by the administrator among the people of the server, also from
   outside the group. A coach is a friend or a professional: the app makes no difference. The administrator
   cannot accept in the place of a person.
6. **The same endpoints, in the place of the person**, through a header (`X-Person`), instead of a second set.
   What each level may do is a list of allowed routes and tools; everything else is refused, new routes
   included until someone adds them.
7. **What a coach writes is there at once.** The person has already said yes, and can go back to an earlier
   version of a routine. What the assistant of a coach writes stays a proposal, which the coach or the person
   approves.
   (2026-12-30: also when the person lets their own assistant change routines alone, and over REST too.)

## Consequences

- In the web app, opening a person shows the same pages as that person sees, without what the level does not
  give. Their data is kept apart on the device and deleted on the way out.
- Whoever has the disk of the server can still read everything.
- To share with a single person, make a group of two.
- An assistant connects once for every person it works for, with the same token and another header.
  (2026-12-30: one connection is enough, also with a sign-in, when the coach allows it; the person is chosen at each call.
  `../mcp.md`, "For a coach".)
