# backend

Self-hosted liftTracker backend. Version 0.1 stores your **workouts and sensor
recordings** sent by the app, so you have a copy on your own server for analysis. API:
[`docs/api.md`](../docs/api.md). Sync, web dashboard and MCP server come later.

Italian: [README.it.md](README.it.md).

- One Docker container, data in a Docker volume (SQLite database + recording files).
- Every request needs a personal token. Tokens are created on the server and stored
  only as hashes.
- Image: `ghcr.io/godofpolenta/lifttracker-backend` (amd64 and arm64), built by CI.
  The `latest` tag follows `main`; releases get a version tag such as `0.1.0`.

## Install on a NAS or any Docker host

You need a machine with Docker and Docker Compose (Synology Container Manager, QNAP
Container Station, Unraid, TrueNAS or a Linux PC).

1. Create a folder on the NAS, e.g. `lifttracker`, and copy into it
   [`compose.yaml`](compose.yaml) and [`.env.example`](.env.example). Rename the
   copy of `.env.example` to `.env` and change the port if 8000 is already taken.
2. Start it:
   - **Command line (SSH):** `cd` into the folder and run `docker compose up -d`.
   - **Synology Container Manager:** Project → Create, choose the folder, it finds
     `compose.yaml`; confirm.
3. Check it: open `http://<NAS address>:8000/healthz` in a browser on your home
   network. It must answer `{"status":"ok"}`.
4. Create your user and the phone's token (replace `alice` with any name you like):

   ```sh
   docker compose exec backend lifttracker-admin create-user alice
   ```

   The token (`lt_…`) is printed **only once**: put it in the app settings (or a
   password manager) right away. Other commands: `create-token alice --label pc`,
   `revoke alice` (all tokens) or `revoke alice --label phone`, `list-users`.
   On Synology without SSH, open the container → Terminal → Create → `bash`, and run
   the same command without `docker compose exec backend`.

### TrueNAS SCALE 24.10 or later

1. **Datasets → Add Dataset** under your pool, name `lifttracker`, preset *Apps*.
2. **Apps → Discover Apps → ⋮ (top right) → Install via YAML**, name `lifttracker`,
   and paste (replace `tank` with your pool name):

   ```yaml
   services:
     backend:
       image: ghcr.io/godofpolenta/lifttracker-backend:latest
       restart: unless-stopped
       user: "568:568"
       ports:
         - "8000:8000"
       volumes:
         - /mnt/tank/lifttracker:/data
   ```

   User 568 is TrueNAS's `apps` user, which owns datasets created with the *Apps*
   preset.
3. Open `http://<NAS address>:8000/healthz` from a device at home: it must answer
   `{"status":"ok"}`.
4. **Apps → lifttracker → Workloads → Shell** (the `>_` icon), then run
   `lifttracker-admin create-user <name>` and keep the printed token.
5. Updating: **Apps → lifttracker → Update** when offered, or edit the app and save
   to pull `latest` again. The data stays in the dataset; include it in your snapshot
   tasks.

**Updating:** `docker compose pull && docker compose up -d` (Container Manager:
Project → Action → Build / Update image).

**Backup:** the data lives in the Docker volume `lifttracker_lifttracker-data`. Back
up the NAS's Docker volumes folder, or copy it out with
`docker compose cp backend:/data ./backup`.

## Security

- Keep the port reachable **only from your home network**. Do not forward it on the
  router.
- To reach it from outside, use a VPN (WireGuard, Tailscale) or an HTTPS tunnel
  (Cloudflare Tunnel, Tailscale Funnel) in front of it, never plain HTTP on the
  internet. The token is required anyway, but without HTTPS it travels in clear.
- Revoke a token immediately if a phone is lost: `lifttracker-admin revoke <name>
  --label phone`.

## Develop and test on Windows (PowerShell)

1. Install uv: `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`,
   then open a new PowerShell.
2. From this folder:

   ```powershell
   uv sync
   uv run ruff format .
   uv run ruff check .
   uv run pytest
   ```

3. Run it locally with a data folder inside the repo folder (ignored by git):

   ```powershell
   $env:LIFTTRACKER_DATA_DIR = "data"
   uv run lifttracker-admin create-user dev
   uv run uvicorn lifttracker_backend.main:app --port 8000
   ```

   Then try `curl.exe -H "Authorization: Bearer <token>" http://127.0.0.1:8000/api/v1/workouts`.

Configuration is only through environment variables: `LIFTTRACKER_DATA_DIR`
(default `/data`) and `LIFTTRACKER_MAX_RECORDING_MB` (default 200).
