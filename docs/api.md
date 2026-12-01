# Backend REST API

Version 0.2. Interface between the Android app (and tools) and the self-hosted backend.
Phase 0 only covers **upload and download of workouts and sensor recordings**, so a
user can keep a copy of their data on their own server and analyse it. Sync in both
directions, the dashboard and the MCP server (`mcp.md`) come later and extend this
document.

Field names, units, enumerations and identifiers follow `data-model.md`.

## Transport and authentication

- JSON over HTTP; the base path is `/api/v1`. Run it behind HTTPS (reverse proxy or
  tunnel) whenever it is reachable from outside the local network.
- Every endpoint under `/api/v1` needs a per-user bearer token:
  `Authorization: Bearer <token>`. A missing or unknown token gets `401`.
- A token sees only its own user's data. Another user's object gets `404`, never
  `403`, so ids of other users cannot be probed.
- Tokens are random, at least 32 bytes, shown once when created and stored only as a
  SHA-256 hash. They are created and revoked with the admin command line inside the
  container (see `backend/README.md`), never through the API.
- `GET /healthz` is the only endpoint without a token, for the container health check.
  It returns `{"status": "ok"}` and nothing else.

Errors are `{"error": "<snake_case_code>", "message": "<text>"}` with a 4xx or 5xx
status.

## Workouts

### `PUT /api/v1/workouts/{workout_id}`

Creates or replaces a workout with its exercises and sets (idempotent: the app may
send the same workout again after any change). The body is a **workout document**:

```json
{
  "schema": "lifttracker.workout/1",
  "id": "0192f3a4-…",
  "name": "Workout 2026-12-01",
  "started_at": "2026-12-01T18:02:11Z",
  "ended_at": "2026-12-01T19:10:40Z",
  "time_zone": "Europe/Rome",
  "notes": null,
  "source": "app",
  "app_version": "0.0.1",
  "exercises": [
    {
      "id": "0192f3a4-…",
      "position": 1,
      "exercise": {"id": "0192f3a4-…", "name": "Bench press", "source": "custom", "source_ref": null},
      "notes": null,
      "sets": [
        {
          "id": "0192f3a4-…",
          "position": 1,
          "set_type": "normal",
          "load_kg": 60.0,
          "load_mode": "total",
          "reps": 8,
          "reps_left": null,
          "reps_right": null,
          "rpe": null,
          "completed": true,
          "started_at": "2026-12-01T18:05:02Z",
          "ended_at": "2026-12-01T18:05:31Z",
          "origin": "manual",
          "sensor_config": "wrist"
        }
      ]
    }
  ],
  "recordings": [
    {"id": "0192f3a4-…", "sha256": "…", "started_at": "…", "ended_at": "…"}
  ],
  "updated_at": "2026-12-01T19:10:41Z"
}
```

- Set fields not listed above (`duration_s`, `distance_m`, `rir`, `notes`,
  `planned`, `rest_planned_s`) may be present with the meaning in `data-model.md`.
- The exercise is embedded by value (id, name, source, catalog reference), so the
  server does not need the app's catalog. An optional `name_it` carries the Italian
  name when the writer knows it; `name` is the English (or only) name.
- A workout exercise may carry `superset_group` (integer): exercises with the same value
  were performed as a superset.
- `recordings` lists the sensor recordings taken during the workout; their files are
  uploaded separately. A workout without sensors has an empty list.
- Answers `200` with `{"id": …, "updated_at": …}`. If the stored copy has a later
  `updated_at`, the server keeps it and answers `409` with the stored `updated_at`.
- The app writes the same document when the user exports a workout to a file
  (`<workout_id>.lt-workout.json`).

### `GET /api/v1/workouts?since=<instant>&limit=<n>`

Lists the user's workouts, newest first: `{"workouts": [{"id", "name", "started_at",
"ended_at", "updated_at", "exercise_count", "set_count", "recording_count"}]}`.
`since` filters on `updated_at`; `limit` defaults to 50 (maximum 500).

### `GET /api/v1/workouts/{workout_id}`

Returns the stored workout document.

### Downloading history into the app

The app can pull the user's workouts from the server into a local profile (for example
after a one-off import, `data-model.md`): it lists `GET /api/v1/workouts?limit=500`,
fetches each workout it does not have yet and stores it under the profile the user
picks, creating any exercise it does not know from the embedded reference (same id).
Workouts already present locally are left untouched. A downloaded workout keeps its
`source`; the app does not upload it again unless the user edits it.

## Recordings

### `PUT /api/v1/recordings/{recording_id}`

Uploads a sensor recording (`.lt-rec.zip`, `recording-format.md`) as the raw request
body, `Content-Type: application/zip`, with headers:

- `X-Sha256`: hex SHA-256 of the body; the server rejects a mismatch with `400`.
- `X-Workout-Id` (optional): the workout the recording belongs to.

Idempotent: the same id with the same hash answers `200` without storing it again; the
same id with a different hash answers `409`. Maximum size 200 MB.

### `GET /api/v1/recordings?workout_id=<id>`

Lists recordings: `{"recordings": [{"id", "workout_id", "sha256", "size_bytes",
"uploaded_at"}]}`.

### `GET /api/v1/recordings/{recording_id}`

Downloads the recording file.

## Change log

- 0.1 (2026-12-01): workout and recording upload/download, per-user tokens.
- 0.2 (2026-12-01): optional `name_it` on the embedded exercise, optional `superset_group` on a workout exercise; app download of history.
