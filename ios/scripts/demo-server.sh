#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Runs the backend with the web app and an empty invented user on port 8000, for the simulator.
set -euo pipefail
cd "$(dirname "$0")/../.."
mkdir -p ios/build
(cd web && npm ci --silent && npm run build --silent)
export LIFTTRACKER_DATA_DIR="$PWD/ios/build/demo-data" LIFTTRACKER_WEB_DIR="$PWD/web/dist"
mkdir -p "$LIFTTRACKER_DATA_DIR"
cd backend
uv sync --frozen --quiet
uv run lifttracker-admin create-user demo | grep -o 'lt_[A-Za-z0-9_-]*' | head -n 1 >../ios/build/demo-token
nohup uv run uvicorn lifttracker_backend.main:app --port 8000 >../ios/build/demo-server.log 2>&1 &
for _ in $(seq 1 30); do curl -fsS http://127.0.0.1:8000/healthz >/dev/null 2>&1 && exit 0; sleep 1; done
echo "The server did not start"; cat ../ios/build/demo-server.log; exit 1
