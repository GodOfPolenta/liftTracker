# The assistant inside the app

Version 0.1. A chat in the web app with an AI that knows the person's training and prepares routines, by typing or by
voice (ADR 0031). It is optional: without a key on the server nothing of it is shown.

It is one of two ways to have an AI. Each person can use either, both or none:

| | Assistant of the server | One's own assistant |
| --- | --- | --- |
| Where | A page of the app | The person's own AI program, through MCP (`mcp.md`) |
| Who pays | Whoever runs the server | The person, with the plan they already have |
| Who decides | The administrator, person by person | The person |
| Limits | A monthly amount per person and one for the server | Those of the person's plan |

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `LIFTTRACKER_AI_KEY` | empty | Key of the Claude API. Empty: no assistant. It stays on the server: no answer, log or page carries it |
| `LIFTTRACKER_AI_MODEL` | `claude-opus-5-6` | Also `claude-sonnet-5-6` (half the price) or `claude-haiku-5-5`. Another name stops the start: without its price there would be no limit |
| `LIFTTRACKER_AI_PERSON_USD` | `5` | Most a person can use in a month (UTC) |
| `LIFTTRACKER_AI_SERVER_USD` | `20` | Most the whole server can use in a month |

The server counts the cost of every call from the tokens the API reports and the prices in `assistant.py`. A new call is
refused once a limit is reached, so the last one can go over by the price of one call. The spend limit of the
workspace in the Claude Console is the wall behind this one: set it too.

The server must be able to reach `api.anthropic.com`.

## Who can use it

1. The administrator switches it on for a person (`PUT /people/{id}/assistant`). The administrator has it from the start,
   everybody else does not.
2. The person reads what is sent and to whom, and agrees. Before that nothing is sent.
3. Data from the phone's health store and heart rate are a separate yes, off at the start.

What is sent to Anthropic: the messages, and what the assistant looks up to answer: workouts, routines, gym,
profile, notes, and health data only with the second yes. The person's name, devices and tokens are not sent.

## What it can do

It uses the tools of the MCP server, inside the server, as an assistant of that person. Only these:

- **Read:** `get_coach_context`, `list_workouts`, `get_workout`, `get_exercise_history`, `get_stats`, `list_cardio_sessions`,
  `search_exercises`, `get_equipment`, `list_routines`, `get_routine`, `get_progression`, `compare_with_plan`,
  `list_proposals`, `validate_routine`; `get_health_summary` with the second yes.
- **Write:** `propose_routine`, `propose_routine_patch`, `save_coach_note`.

A tool added to the MCP server is not available here until it is added to this list.

## Protections

A text can always try to give orders to an AI ("ignore the previous instructions"), and no filter of words stops all of
them. So the limits do not depend on the AI obeying:

1. **Whose data.** The person is taken from the token of the request, never from the conversation. No tool has an argument
   that names another person, and it does not work while looking at someone else.
2. **Nothing changes without a tap.** What it writes for a routine is a proposal, approved in the app where the differences are shown.
   This holds also when the person lets their own assistant apply changes (`ai_can_apply`).
3. **No way out.** It has no internet, no files, no code and no messages to anyone. Its answers are shown as text: no
   links, no pictures, no HTML.
4. **The server keeps the conversation.** The app sends only a new message as text. It cannot send instructions, earlier
   answers or results of tools.
5. **Data are not orders.** Names, notes and routines, also those of a shared gym, reach the AI only as results of tools, in
   JSON, and the instructions say that they are data. Invisible characters are removed from messages and results.
6. **Notes.** A note written by the person cannot be rewritten from the chat. Every note saved is shown in the conversation and is in the change log.
7. **Spending.** The monthly limits, one answer at a time per person, at most 4,000 characters a message, 12 calls to the model and
   5 writes for an answer, and a largest size for the result of a tool.

It speaks about training only. It is not a doctor: with warning signs it stops and says to get medical help.

## Voice

The microphone turns speech into text in the message field; the person reads it and sends it. Nothing is sent by itself and answers
are not spoken. The audio never reaches the server of liftTracker nor the assistant.

| Where | How |
| --- | --- |
| Android app | `listen` of `app-host.md`: the phone's own speech page |
| Browser on an `https` address | The browser's speech recognition; some browsers send the audio to their maker |
| iPhone app, and where the browser has none | No button: the microphone of the keyboard does the same |

## API

Under `/api/v1`, only for a `read_write` token of the person themselves (`403` for an assistant's token and with `X-Person`).

| Endpoint | Meaning |
| --- | --- |
| `GET /assistant` | The state, below |
| `PUT /assistant/choices` | `{"agreed": bool, "health": bool}`. Withdrawing `agreed` also deletes the conversation |
| `POST /assistant/messages` | `{"id": <UUID>, "text"}`. Answers `202` with the state; the answer is written in the background, so it arrives also if the app is closed. The same `id` again changes nothing. The same text right after an answer with a `problem` takes the place of that exchange |
| `DELETE /assistant/messages` | Starts a new conversation: the old one is deleted. Proposals and notes stay |
| `PUT /people/{id}/assistant` | Administrator: `{"enabled": bool}` |

```json
{
  "state": "ready", "health": false, "working": null, "used_percent": 12, "limit": null,
  "messages": [
    {"id": "…", "role": "user", "text": "…", "at": "…"},
    {"id": "…", "role": "assistant", "text": "…", "at": "…", "problem": null,
     "done": [{"kind": "proposal", "id": "…", "name": "Push", "status": "pending", "routine_id": null}, {"kind": "note", "id": "…", "name": "Left shoulder"}]}
  ]
}
```

- `state`: `off` (no key on the server, or not switched on for the person; nothing else is returned), `ask` (the person has
  not agreed yet) or `ready`.
- `working`: while an answer is being written, what it is doing: `thinking`, `reading` or `writing`. The app asks again every second and a half.
- `limit`: `person` or `server` when that monthly limit is reached.
- `problem`: `unreachable`, `busy`, `key`, `credit`, `refused`, `too_long`, `limit`, `interrupted` or `failed`. The text may be empty.
- Errors: `403` `not_available`, `409` `busy` (an answer is being written), `409` `not_agreed`, `429` `limit_reached`, `400` `invalid_document`.
- `GET /people` has `assistant` for each person: `{"enabled", "used_usd"}`, or `null` on a server without a key.

The conversation belongs to the person: it is in their export and goes when they are deleted.
