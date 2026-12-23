# 0021. One press for the belt and the recording

Date: 2026-12-23 · Status: Accepted · Amends [0018](0018-heart-rate-and-treadmill-automation.md)

## Context

At the end of a treadmill session there were three things to do: stop the belt, end the
recording, tick the set. At the start there were two. One press should do.

ADR 0018 let the app stop the belt and change the incline, but never start it. A belt that moves
on a remote command can surprise a person on it or near it, and an accidental touch on a watch is common.

## Decision

- **Ending is one press anywhere**: the treadmill screen, its notification, the set's tick on the phone or on
  the watch. The machine slows the belt down by itself. A tick waits 5 s, so the watch's existing "Undo"
  covers a touch by mistake; no second confirmation is asked while walking.
- **Starting is one press on the treadmill screen only**, after a countdown that can be cancelled.
- **The phone decides, not the watch.** It holds the link and knows which set is being recorded, so the
  messages of the watch and its app do not change.
- **A command is not a result.** The app looks at the reported speed and warns loudly when the
  belt did not stop.
- The speed is still never sent.

## Consequences

- A set ticked by mistake and not undone in time stops the belt. It slows down gradually, and can be started again.
- The machine chooses its starting speed, and some may resume the one before a pause.
- The treadmill's own safety key stays in use, as in 0018.
