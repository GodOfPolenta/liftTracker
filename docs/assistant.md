# The assistant inside the app

Version 0.7. A chat in the web app with an AI that knows the person's training and prepares routines, by typing or by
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

The server must be able to reach `api.anthropic.com`. A server closed off from the internet can be given that one address and no
other: `backend/README.md`, "Only the way to the AI".

## Who can use it

1. The administrator switches it on for a person (`PUT /people/{id}/assistant`). The administrator has it from the start,
   everybody else does not.
2. The person reads what is sent and to whom, and agrees. Before that nothing is sent.
3. Data from the phone's health store and heart rate are a separate yes, off at the start.

What is sent to Anthropic: the messages, the pictures the person adds, and what the assistant looks up to answer: workouts, routines, gym,
profile, notes, and health data only with the second yes. The person's name, devices and tokens are not sent.

## What it can do

It uses the tools of the MCP server, inside the server, as an assistant of that person. Only these:

- **Read:** `get_coach_context`, `list_workouts`, `get_workout`, `get_exercise_history`, `get_stats`, `list_cardio_sessions`,
  `search_exercises`, `get_equipment`, `list_routines`, `get_routine`, `get_progression`, `compare_with_plan`,
  `list_proposals`, `validate_routine`, `list_friends`, `get_friend_training`; `get_health_summary` with the second yes.
- **Write:** `propose_routine`, `propose_routine_patch`, `propose_routine_for_friend`, `save_coach_note`.
- **Only here, not in the MCP server:** `draft_feedback` ("Feedback on the app"), `propose_gym_change` ("Equipment of a gym") and
  `propose_workout_change` ("A workout").

Reading is most of the cost of an answer, so in this chat the results of the reading tools are shorter than in MCP: nothing for what
is empty, and a list of three or more alike things as a table, `{"columns": ["date", "best.reps"], "rows": [["2026-01-05", 8]]}`. A
routine keeps its form (`data-model.md`), because the AI writes it back in the same one. When the question is not about loads or
progress, `get_coach_context` is asked with `brief`.

A tool added to the MCP server is not available here until it is added to this list.

## Protections

A text can always try to give orders to an AI ("ignore the previous instructions"), and no filter of words stops all of
them. So the limits do not depend on the AI obeying:

1. **Whose data.** The person is taken from the token of the request, never from the conversation. No tool changes the data of another person: a routine for a friend
   (`shared-routine.md`) names one who shares with the person, reads only what that friend shares, and is sent by the person; and the chat does not work while looking at someone else.
2. **Nothing changes without a tap.** What it writes for a routine is a proposal, approved in the app where the differences are shown.
   This holds also when the person lets their own assistant apply changes (`ai_can_apply`).
3. **No way out.** It has no internet, no files, no code and no messages to anyone. Its answers are shown as text: no
   links, no pictures, no HTML.
4. **The server keeps the conversation.** The app sends only a new message as text. It cannot send instructions, earlier
   answers or results of tools.
5. **Data are not orders.** Names, notes and routines, also those of a shared gym, reach the AI only as results of tools, in
   JSON, and the instructions say that they are data. Invisible characters are removed from messages and results.
6. **Pictures.** What is written in a picture is data like the rest: read, never obeyed. The rest of this list holds whatever it says.
7. **Notes.** A note written by the person cannot be rewritten from the chat. Every note saved is shown in the conversation and is in the change log.
8. **Spending.** The monthly limits, one answer at a time per person, at most 4,000 characters a message, 12 calls to the model and
   5 writes for an answer, and a largest size for the result of a tool.

It speaks about training only. It is not a doctor: with warning signs it stops and says to get medical help.

## For a chosen gym

A person can train in more than one gym: at home, at a friend's who shares theirs, in a commercial one.

- With two or more gyms the chat shows the one it writes for: the person's own ("Use as my gym") until they choose another above the field. The choice
  holds for six hours after the last message about it and changes nothing else. Naming a gym in the message works too, and wins.
- The AI gets only the id of the gym next to the message. The name and the equipment are results of `get_equipment`, like all data written by people.
- Adapting a routine to a gym makes a new routine. The first one stays for when the person is back where it was made for.
- The page of a gym and that of a routine open the chat with the first words already written. The person completes and sends them.

## A workout

During a workout the person can say what went differently (a set failed, one logged wrong, some forgotten) and have it corrected, or
have what is left changed. The same holds for a finished workout.

1. The workout in progress is only on the device that logs it. The app sends it with every message while it is open, without heart rate, bar speed
   and answers on how the person feels. The server keeps the one of the last message only, until the next message or a new conversation. The AI gets its id next to the
   message, and reads it with `get_workout`. A finished workout is read from the server.
2. The assistant writes the change down with `propose_workout_change`: values of sets that are there (`set_type`, `load_kg`, `load_mode`, `reps`,
   `duration_s`, `distance_m`, `rir`, `done`), sets to add or remove, exercises to add, replace or remove,
   and for each exercise the rests (`rest_s`, `warmup_rest_s`), whether it is counted for each side (`per_side`) and its session note (`session_notes`, the whole of it). `order` is the whole workout as lists of exercises,
   those of one list done in turns: it moves them and makes, changes and undoes supersets. `next` is the exercise to do now. Rests, `order` and `next` are only for the workout in progress. A set done without reps, time or
   distance is refused, and so is a new load for a set still to do that the gym cannot make. What was already lifted is written as it was.
3. The app shows what would change in the workout **as it is now** on that device, worked out from the workout before and after. Nothing changes until the person
   approves. A new change for the same workout takes the place of the one still waiting.
4. On approval the app applies it to the workout of that moment, so a set done in the meantime stays exactly as it was logged, whatever the change says; what is no longer there is left out. Applied twice it
   changes nothing more. Then it tells the server only what was chosen. On another device the card says that the workout is not there.
5. A set marked done afterwards has no `ended_at`: nobody knows when it was. The exception is the set to do, when it is the only one told: it was done when the
   person wrote, and its rest runs from there. A finished workout keeps its start and end, and never gets sets still to do.

6. When what is left changes, the assistant writes a `note`: in one line, what was changed and the reason the person gave. It is on the card, and on approval
   it is added to the notes of the workout, where whoever reviews the routines later finds it. How to adapt is in `routine_guide.md`,
   "Changing today's workout".

An exercise in the place of another one takes the rest of that place, unless the change gives one, and its goal when the reps are within it; it starts without notes.
Two written each in the place of the other keep their notes, goals and link to the routine, as with `order`. A session note that the person changed while the change waited is
kept, and the new one goes after it.

The rule: what the person can change of the workout on its page, the assistant can propose. What is one tap for the person stays with them, because approving would be a tap
too: pause, finish, discard, 15 seconds more or less. The note of the routine changes with the routine.

An assistant that the person connected can do the same from its own chat (`mcp.md`, "Implemented in backend 0.58"). Its change is shown in the workout.

Only that workout changes. For the next times the assistant proposes a change to the routine, if the person wants it.

## Equipment of a gym

A gym can be described to the assistant, in words or with pictures, instead of filling in its page: a new one, or what is missing or
wrong in one that is there.

1. The assistant writes it down with `propose_gym_change`: a `name`, equipment to `add`, to `change` and to `remove`. A bar, a plate or a dumbbell without
   its weight is refused, so it has to ask. It can write names, quantities, weights that a weight is a kettlebell (`subkind`) and that a size of plates is not counted (`unlimited`), all shown on the card, and no other field. The tool exists only in this chat; an assistant from outside uses `save_gym` (`mcp.md`).
   An accessory is an `other` with its name; what has no kind of its own is written the same way.
2. The chat shows what would change in the gym **as it is now**. Nothing is saved until the person approves, and only what they saw is saved. A new change for the same gym takes the place of
   the one still waiting.
3. On approval only those pieces change: what was edited by hand in the meantime stays.
4. A gym that the person may not edit stays as it is. The card says so, and the change goes in a private copy, which becomes the gym they use.
   A new gym is private, and becomes the one they use only when they had none.

## Pictures

For a routine on paper or in another app: the assistant writes out what it reads, so that mistakes can be seen, and then either
makes it a proposal or talks about how to change it first, as the person prefers. It asks when the message does not say which.

- At most 4 a message. The app makes each one a JPEG of at most 2,000 pixels a side before sending it, which leaves behind the
  place and the other data that cameras write in the file.
- The server does not trust that: it takes only JPEG, of at most 1.5 MB and 2,576 pixels a side, and keeps only the parts that make the picture. Place, comments,
  previews and anything after its end are thrown away. It never decodes the picture.
- A picture stays on the server only while the assistant may need it: at most 24 hours, less when the chat is started again, the assistant is
  turned off, health data are switched off, or the conversation gets long. Then the assistant has only the words. Pictures are not in the export.
- A picture costs about 1 to 2 cents of USD the first time with the default model, and counts in the limits like the rest.

## Feedback on the app

Something that does not work, or an idea, can be told to the assistant in the chat.

1. The assistant writes it down with `draft_feedback`: `kind` (`problem` or `idea`) and `text`, at most 1,500 characters, without health data or
   anything else the reader does not need. The chat shows that text.
2. The person sends it or not. Until then nobody else sees it; starting the chat again deletes it.
3. What is sent stays on that server. Only the administrator reads it, with the person's name, in the app (`GET /feedback`). Whoever sends copies to
   another server and is administrator there too also finds the feedback of that server, asked by the home server through the
   connection it already has (`api.md`, "Copy to another server").
4. The administrator's own assistant can read it with the MCP tool `list_feedback`, without names, and take it off the list with `close_feedback` (`mcp.md`).

Nothing is ever published by the server: opening an issue is up to whoever has read the feedback.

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
| `POST /assistant/messages` | `{"id": <UUID>, "text", "pictures"?, "gym_id"?, "workout"?}`; `workout` is the document of the workout in progress (`data-model.md`), of at most 200 kB, `400` when it is not valid; `gym_id` is the gym the message is about (`404` `gym_not_found` when the person cannot use it); `pictures` is a list of JPEG files in base64, and with them `text` may be empty. Answers `202` with the state; the answer is written in the background, so it arrives also if the app is closed. The same `id` again changes nothing. The same text right after an answer with a `problem` takes the place of that exchange, and keeps its pictures |
| `DELETE /assistant/messages` | Starts a new conversation: the old one is deleted. Proposals and notes stay |
| `PUT /assistant/feedback/{id}` | `{"send": bool}`: sends a draft or drops it. `409` `already_decided` after the first answer |
| `PUT /assistant/gym-changes/{id}` | `{"approve": bool, "seen", "copy_name"?}`; to approve, `seen` is the one of the `change` that was shown. `409` `gym_changed` when the gym is no longer like that, `409` `already_decided` after the first answer |
| `PUT /assistant/workout-changes/{id}` | `{"approve": bool}`: what the person chose, once the app has applied it. The same answer again changes nothing; the other one is `409` `already_decided` |
| `PUT /people/{id}/assistant` | Administrator: `{"enabled": bool}` |
| `GET /feedback` | Administrator: `{"feedback": [Feedback], "away": null or {"server", "feedback": [Feedback] or null}}`, only what is still to handle, newest first. `away` is the other server, with `null` when it does not answer. It is `null` where there is none or the person is not administrator there |
| `PUT /feedback/{id}` | Administrator: `{"done": true}` takes it off the list. The `id` of the other server starts with `away:` |

`Feedback` is `{"id", "at", "name", "kind", "text", "version"}`; `version` is the one of the server when it was sent. The last two endpoints work also without a
key for the assistant.

```json
{
  "state": "ready", "health": false, "working": null, "used_percent": 12, "limit": null,
  "messages": [
    {"id": "…", "role": "user", "text": "…", "at": "…", "pictures": 0, "gym_id": null},
    {"id": "…", "role": "assistant", "text": "…", "at": "…", "problem": null,
     "done": [{"kind": "proposal", "id": "…", "name": "Push", "status": "pending", "routine_id": null}, {"kind": "note", "id": "…", "name": "Left shoulder"}]}
  ]
}
```

- `done` can also have `{"kind": "feedback", "id", "name", "status"}`: `name` is the whole text, `status` is `draft`, `sent`, `dismissed` or `done`.
- `done` can also have `{"kind": "gym", "id", "name", "status", "gym_id", "change"}`: `status` is `pending`, `approved` or `dismissed`; `gym_id` is the gym that has
  the change once approved. `change` is there while it is pending: `{"new", "copy", "gym", "name", "add": [equipment], "change": [{"before", "after"}], "remove": [equipment], "seen"}`.
- `done` can also have `{"kind": "workout", "id", "name", "status", "workout_id", "change"}`: `status` as for a gym. `change` is there while it is pending:
  `{"sets": {<id>: values}, "remove_sets": [id], "add_sets": [{"exercise", "sets"}], "add_exercises": [{"id", "exercise_id", "in_place_of", "sets"}], "remove": [id]}`,
  where the values are those of `workout_set` and new sets and exercises have the `id` they will keep.
- `state`: `off` (no key on the server, or not switched on for the person; nothing else is returned), `ask` (the person has
  not agreed yet) or `ready`.
- `working`: while an answer is being written, what it is doing: `thinking`, `reading` or `writing`. The app asks again every second and a half.
- `limit`: `person` or `server` when that monthly limit is reached.
- `problem`: `unreachable`, `busy`, `key`, `credit`, `refused`, `too_long`, `limit`, `interrupted` or `failed`. The text may be empty.
- Errors: `403` `not_available`, `409` `busy` (an answer is being written), `409` `not_agreed`, `429` `limit_reached`, `404` `gym_not_found`, `400` `invalid_document`.
- `GET /people` has `assistant` for each person: `{"enabled", "used_usd"}`, or `null` on a server without a key.

The conversation and the feedback belong to the person: they are in their export and go when they are deleted.
