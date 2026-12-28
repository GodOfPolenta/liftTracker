# 0032. Pictures and feedback in the chat, and a server that reaches only the AI

Date: 2026-12-28 · Status: Accepted · Extends [0031](0031-an-assistant-inside-the-app.md)

## Context

Many people have a routine on paper or in another app. Who tries the app has things to say about it and no simple way to do so. And a
server shared with friends may be closed off from the internet on purpose, while the assistant needs one address of it.

## Decision

- **Pictures go to the model that already answers**, not to a separate text recognition. The app draws them again, smaller, and the server keeps
  only the parts of the JPEG that make the picture, without decoding it: no image library, so nothing that a crafted file could break.
- **They are kept for a day at most**, because the conversation about a routine takes more than one message, and no longer than that.
- **Feedback is a draft that the person sends**, kept on their server and read by its administrator, in the app or with their own assistant.
  The server opens no issues: it would need a key to a public place, and what people write can be personal.
- **The home server asks the other one for its feedback** over the connection of ADR 0026. The direction does not change: the other one
  never connects to home.
- **A small relay is the only way out** for a closed server. It carries the names of the AI's address inside the closed network, passes on
  only connections to that name, and cannot read them: the encryption stays between the backend and the AI.

## Consequences

- After a day the assistant has only its own words about a picture, so it is told to write out what it reads.
- Marking feedback as done is the one thing, besides copies, that the home server writes on the other one.
- A closed server that gets the relay sends data to one more company, only for the people who have the assistant switched on and agreed.
