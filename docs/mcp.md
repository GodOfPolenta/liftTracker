# MCP server

Contract version: **0.1** (draft) · Status: under review · Implementation: phase 4

The backend exposes a [Model Context Protocol](https://modelcontextprotocol.io) server
so an AI assistant can act as a personal trainer: read the athlete's full context and
history, and propose programs and routines. It is designed now because it shapes the
data model (`data-model.md`); it is implemented with the backend.

## Goals

- Give the AI **all the context** a human coach would have: profile, goals,
  limitations, equipment, coach memory, full history with sensor metrics.
- Let the AI **write safely**: changes to routines and programs are proposals that the
  user approves in the app, validated against the real equipment before saving.
- Be **reliable for agents**: partial updates, idempotent creates, paginated reads,
  precise errors.

## Transport and authentication

- Streamable HTTP transport at `/mcp` on the backend (stdio is not offered: the server
  needs the database).
- Every request needs a bearer token (`Authorization: Bearer <token>`). Tokens are per
  user, created in the app or the web dashboard, with scope `read` or `read_write`.
- A token only sees its own user's data. A user may grant a token access to other
  profiles of the same installation (e.g. a coach token for two athletes); every tool
  then takes a `user_id` argument, defaulting to the token's user.
- Every write is recorded in `ai_change_log` with the token, the tool, the arguments
  and the result, and is visible in the app.

## Conventions

- Units are SI and field names match `data-model.md` (`load_kg`, `load_mode`, `rest_s`…).
- Lists are paginated with `cursor` and `limit` (default 50, max 500) and return
  `next_cursor`.
- Dates are ISO 8601; date ranges are `from` (inclusive) and `to` (exclusive).
- Every tool that creates something takes an optional `idempotency_key`; repeating a
  call with the same key returns the original result instead of creating a duplicate.
- Errors use MCP tool errors with a stable `code` (`not_found`, `forbidden`,
  `validation_failed`, `conflict`, `rate_limited`) and a human-readable message.

## Resources

Static or slow-changing context, readable without a tool call.

| URI | Content |
| --- | --- |
| `lifttracker://users/{user_id}/profile` | Profile, goals, limitations, availability, preferences |
| `lifttracker://users/{user_id}/equipment` | Stations and equipment, plus the computed achievable loads per implement |
| `lifttracker://users/{user_id}/coach-memory` | All coach memory entries |
| `lifttracker://catalog/exercises` | Exercise catalog (built-in and the user's custom exercises) |
| `lifttracker://users/{user_id}/programs/active` | Active program with blocks and schedule |

## Tools: reading

| Tool | Purpose |
| --- | --- |
| `get_profile` | Profile, latest body measurements and their trend |
| `list_body_measurements` | Measurements by kind and date range |
| `get_equipment` | Inventory, stations, achievable loads |
| `search_exercises` | By name (IT/EN), muscle, equipment available to the user, `vbt_capable` |
| `list_workouts` | Filter by date range, exercise, routine, program; summary per workout |
| `get_workout` | Full workout: exercises, sets (type, `load_kg` + `load_mode`, reps or reps per side, RPE/RIR, notes, origin, start/end), per-rep sensor metrics, rest actual vs planned, changeover times, duration actual vs planned |
| `get_exercise_history` | All sets of one exercise over time, with e1RM per session |
| `get_stats` | Ready-made aggregates: e1RM trend, load-velocity profile, velocity loss per set, weekly volume per muscle, personal records, adherence (planned vs done), readiness indicators (velocity at a known load) |
| `list_routines`, `get_routine` | Routines and folders; a routine's current revision, or a given one |
| `get_routine_history` | Revisions of a routine with authors and comments |
| `list_proposals` | Pending and past proposals with their status |
| `get_program` | A program with blocks, schedule and rotations |
| `get_next_session` | Prescription for the next planned session (targets per set from the progression rules) |
| `export_data` | Bulk JSON or CSV export of a date range, paginated, for long analyses |

## Tools: writing

All writes need a `read_write` token. Writes to routines and programs create
**proposals** by default; the user approves or rejects them in the app, where they
are shown as a diff against the current version.

| Tool | Purpose |
| --- | --- |
| `validate_routine` | Dry run: checks without saving (see "Validation") |
| `propose_routine` | Propose a new routine or a full new version of one |
| `propose_routine_patch` | Partial change: add, remove, replace or reorder an exercise; change one set; set superset groups, rest times, notes |
| `propose_program` | Create or change a program: blocks, phases, deloads, schedule, rotation of accessory variants |
| `withdraw_proposal` | Cancel a pending proposal |
| `set_progression_rule` | Per-exercise progression rule (double progression, linear, velocity based) |
| `create_custom_exercise` | New custom exercise |
| `add_body_measurement` | New measurement |
| `upsert_coach_memory`, `delete_coach_memory` | Maintain the coach memory |
| `add_coach_comment` | Comment on a workout, a set or a routine, shown in the app |

A user setting can let a token apply routine changes directly instead of proposing
them; even then every change creates a revision that can be undone.

## Validation

`validate_routine` and every `propose_*` tool run the same checks and return them in
the proposal's `validation` field:

| Check | Severity |
| --- | --- |
| Every exercise exists and its `equipment_kinds` are available to the user | error |
| Every load is achievable with the user's equipment and increments (e.g. dumbbells in 2 kg steps per hand); the nearest achievable loads are suggested | error |
| Supersets do not use the same station twice | error |
| `load_mode` matches the exercise and is present when `load_kg` is set | error |
| Estimated session duration (sets, reps, rest, changeovers) exceeds the user's limit | warning |
| Exercises the user marked as disliked or that conflict with stated limitations | warning |

## Prompts

Predefined prompts for recurring flows:

| Prompt | Flow |
| --- | --- |
| `weekly_review` | Review last week: adherence, performance trends, fatigue signals, suggestions |
| `end_of_block_review` | Evaluate a finished block against its goals |
| `new_block` | Design the next block from goals, history, equipment and coach memory |

## Live session (later phase)

Optional tools to read the workout in progress and propose adjustments to the
remaining sets (e.g. lower the load after high velocity loss). Proposals are notified
in the app and on the watch and applied only if the user confirms.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First draft |
