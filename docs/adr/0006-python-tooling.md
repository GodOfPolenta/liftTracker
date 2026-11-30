# 0006. Python tooling

Date: 2026-11-30 · Status: Accepted

## Decision

- Python 3.12 for `tools/`, `backend/` and the case (`hardware/case`).
- [uv](https://docs.astral.sh/uv/) for environments and lockfiles (one tool, works well on
  Windows), ruff for lint and formatting, pytest for tests.
- `bleak` for recording sensor data from a Windows PC over BLE, so dumps can be
  recorded before the app supports sensors.
- Backend (phase 4): FastAPI, SQLAlchemy 2 + Alembic, Postgres in production, SQLite
  allowed for development.
- Case: build123d; exports (STL, STEP, 3MF) and a PNG preview are generated in CI.

## Consequences

Each Python project has its own `pyproject.toml` and `uv.lock`.
