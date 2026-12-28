# 0031. An assistant inside the app, with limits that do not depend on it

Date: 2026-12-28 · Status: Accepted · Extends [0030](0030-assistants-that-sign-in.md)

## Context

An assistant can be connected from outside (0030), by who has a plan with an AI company and a server on the internet. Others want to write
or speak to one in the app and get a routine. That needs an API key, whose cost falls on whoever runs the server, and a model that
reads texts written by people, which can try to give it orders.

## Decision

- **Both ways, person by person.** The administrator switches the server's assistant on for a person. Anyone can connect
  their own instead. The switch is also where a paid plan would fit, if there is ever one.
- **The Claude API, called by the backend**, with the official library. The loop and the conversation stay on the server,
  so that data, limits and deletion are in one place. The key never leaves it.
- **The same tools and guide as the MCP server**, through a list of allowed ones. No second implementation to keep in step.
- **Security by what it cannot do.** The person comes from the token, routines wait for a tap, there is no way out for data,
  answers are plain text. The instructions to the model come on top, they are not the protection.
- **Spending is counted here**, in money, per person and for the server, with the prices in the code: a model without a known price does not start.
- **Speech becomes text in the phone or browser** and goes into the field. The person reads it before sending.
- Left out: a second model that screens the messages (it would slow every answer and could only guess, and there is nothing to steal beyond
  the person's own data), a personal API key typed in the app, spoken answers, a fallback to another model.

## Consequences

- `LIFTTRACKER_AI_KEY` is all it takes. Without it, or without a way out to the internet, everything else works as before.
- The answer is written in the background and the app asks for it: closing the app loses nothing, a restart of the server does.
- The tests use a model that does what an attacker wants. They prove the limits, not how well the real one resists or advises.
- When prices or models change, `assistant.py` must change too.
