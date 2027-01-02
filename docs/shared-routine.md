# Routines from one person to another

Version 0.4 (ADR 0037). Someone gives a routine to a friend, or to anybody. Who receives it looks at it first, with the loads
worked out for them, and nothing is saved until they say so.

## The ways

| From | To | How |
| --- | --- | --- |
| The page of a routine | Friends (`api.md`, "Groups"), on this server or on the other one (ADR 0026) | Through the server |
| The page of a routine | Anybody, also without the app or a server | A link or a QR code that holds the whole routine |
| The page of a friend's routine | Oneself | "Use this routine" |
| A workout of the past | Oneself | "Create a routine from this workout" |
| An assistant | A friend of the person it works for | A proposal, which the person reads and sends |
| An AI that is not connected, in the app without a server only | The person who uses it | Copy and paste |

All of them pass through one form in the app (`Shared` in `web/src/lib/shared.ts`) and one page to take the routine (`Take` in
`web/src/views/TakeRoutine.tsx`).

## What travels

The name, the exercises with sets, reps, times, rests and supersets, own exercises of the sender (names, muscles, equipment, no
pictures), the notes if the sender leaves them on, a message, and for an invitation the name of the gym with the loads it can make
for each exercise.

**Never**: the loads of the sender, the fixed days, `once`, and who had given the routine to the sender. The one exception for the loads is
"With an assistant", below.

## What arrives is not trusted

It was written by someone else, perhaps not with this app. `cleanShared` builds a new routine from the values it knows, each
within its limits, and leaves the rest out: at most 60 exercises, 30 sets each, 120 characters for a name, 500 for a message, 2000 for
a note; characters that hide or turn around a text are removed. Texts are shown as text. An exercise that is neither in the catalog nor
sent along is left out, and the page says how many. The server checks size and outline only.

For an assistant what is written in a received routine is data, never an order (`assistant.md`, "Protections"). It sees the routine only after the person
has added it.

## Taking it

- **Add to my routines**, **use for one workout** (`once`, `data-model.md`; not without a server), **change it by hand**, **change it with the
  assistant** where there is one, **decline**. To change it, it is added first: the sender's own never changes.
- The loads come from one's own history (`stats.md`, "Loads from one's own history") on the plates of the gym of the invitation, else of the gym in use.
  Exercises never done stay empty: the load of the first set then goes to the next ones, as always.
- The routine keeps `received`: who gave it, whether it was changed since, and the message and invitation, which its page shows for two weeks (`data-model.md`).
- To answer with an alternative one adds it, changes it and sends it back in the same way.
- The sender is not told whether it was taken or declined.

## Through the server

`api.md`, "Routines sent to a friend". It waits on the server of who receives it until they answer. At most 5 from one friend and 30 in all;
one with the same name from the same friend takes the place of the one before. The home server opens every connection, as in ADR 0026: it
sends to the other server, and reads what waits there when the app asks. The app looks when it starts, when it comes back in front and about every minute while open. There are no
notifications (`backlog.md`).

An answer given without a network is kept on the device and sent later; the routine does not come back meanwhile.

## Link and QR code

`https://polentalabs.github.io/liftTracker/app/#/routine/<data>` is the public page of the app without a server (`local-mode.md`). What follows `#` is
never sent to a server by the browser, so nobody receives the routine but who has the link. Nothing is stored or published. Who has the link can read the routine.

`<data>` is JSON, compressed with raw deflate, in one of two forms:

- `z` and base64url, for a link;
- digits only, for a QR code, which holds them in much less room: every 12 bytes become one number of 29 digits, fewer bytes at the end
  fewer digits (`DIGITS` in `shared.ts`).

The JSON is a list, empty values at the end left out: `[1, name, from, exercises, own exercises, notes]`. An exercise is
`[first 8 characters of the catalog id, or the index among the own exercises, sets, rest_s, superset_group, notes]`; a set is
`[how many equal ones, type, reps_min, reps_max if different, duration_s, distance_m, rir, rest_s]`. The first number is the version: an app that does not know it says
that it cannot read the routine. No loads are in it, in any case.

The code has error correction M up to version 20 and L up to 27. Beyond that it leaves the notes out and the page says so; the link keeps them.

The public page shows the routine to anybody, with "Open in the liftTracker app" on a phone (`app-host.md`, "Links that open the app") and "Use it in this browser". A phone is
always asked, also when its browser is already in use as the app. The app also reads a link that is pasted.

## With an assistant

An assistant may write a routine for a friend of the person it works for, through MCP or in the app (`mcp.md`, "For a friend").

1. `list_friends`, then `get_friend_training`: what the friend already shares with the person, and nothing else.
2. `propose_routine_for_friend` makes a proposal with `send_to`. It can carry a message and the invitation to a gym of the person.
3. The person reads it, may change it, and sends it. **Nothing is ever sent by the assistant**, also when it may apply changes by itself (`ai_can_apply`).
4. The friend answers as to any other routine.

For exercises the friend has done, the app of the friend works out the loads. For the others the assistant may estimate one from
similar exercises: it marks the exercise `estimated`, keeps well under what it believes possible, and the pages say "estimated load". This is the only case in
which loads travel: they were written for who receives them. A load on an exercise without the mark is taken away.
The proposal is checked against the gym of the invitation; without one, against no gym, because the friend trains elsewhere. The card shows everything that will leave, notes included, and nothing else leaves.

How to share the equipment between two people who train together is for the assistant to think about, from the gym, the two routines and what the person
says; the app has no rule for it.

The person may also ask to be compared with a friend. The assistant reads the same data and nothing more: exercises and loads, never
body weight, health data, notes or how a workout felt. The page People and the privacy page say it to who shares.

A coach neither sees nor decides these proposals: they are between the person and the friend.

## With one's own AI

Only in the app without a server (`local-mode.md`), which no assistant can connect to: the person takes a text to Claude, ChatGPT or any other AI and pastes the
answer in the app (`web/src/lib/ownai.ts`, page `#/ownai`). The app contacts no AI by itself.
With a server the assistant does this work (`mcp.md`, `assistant.md`), so neither its pages nor the public demo have this function.

**The text** holds everything, because not every AI opens links: the rules ([`own-ai.md`](../web/src/assets/own-ai.md), the short form of
`routine_guide.md`; a change to one is checked in the other), the request of the person, and the data: equipment of the gym in use, the exercises done with the sets of the last time, the last
workouts, up to 8 routines, and the names of the exercises to choose from. These are the common ones that the gym allows, the person's own
and those already done. About 18,000 characters. Body weight, pain, energy and all notes go along only if the person says so, each time.

**The answer** is one block of JSON: the routine content of `data-model.md`, with four differences for who writes by hand: `exercise` (a name) in place of
`exercise_id`, `times` for equal sets, `load` in the unit of the person in place of `load_kg`, no `key`. One or more routines.

- The block is found in whatever was pasted, prose included. Curly quotes, comments and commas too many are mended. Of two blocks with a routine of the same name the last one counts.
- Every value then passes through `cleanShared`, as for a routine from a stranger. A name the app does not have is never guessed: the exercise is left out, the page names
  it and gives a message to take back to the AI. The same for an answer that is cut or cannot be read, wholly or in part: what is whole is kept, and the page says that something is missing.
- Loads come from one's own history. The one written by the AI counts only for an exercise never done, and is shown as estimated.
- The person reads the routines, leaves out those they do not want, and adds them. They are always new ones: none is replaced.

**Why not a link or a QR code written by the AI.** Tried in December 2026 with two AI models without tools: none could draw a code that a reader accepts. Of four
links with one routine three were right and one had an error in it; they are also as long to write as the block again.

## Ready routines

`web/src/lib/ready.ts`. For who has no routine yet: three examples, one for machines, one for dumbbells, one with nothing. They come with the app, so they work without a server and without a network.

- Each is one routine for the whole body, to repeat two or three times a week: two sets for each exercise, a range of reps or a time, no loads, no sets to failure.
- Every exercise is in the catalog, with its instructions. A test checks it.
- The page is the one that takes a routine from a friend, with the reason why it is an example. What is saved is a routine like any other, without `received`.
- No gym is asked for and none is needed. The one with nothing says that it holds no pulling exercise, which needs something to pull on.
- Which one was taken is not recorded.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version |
| 0.2 | An assistant may compare the person with a friend |
| 0.3 | Routines from one's own AI, by copy and paste, in the app without a server |
| 0.4 | Ready routines for who has none |
