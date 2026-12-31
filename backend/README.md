# backend

Self-hosted liftTracker backend: the hub for your **workouts, routines, gym
equipment and sensor recordings** (ADR 0015). API: [`docs/api.md`](../docs/api.md).
It also serves an MCP server (below), so an AI assistant can read your training and
write routines. From version 0.4 the same container also serves the
[web app](../web/README.md) at `/`: open `http://<server address>:8000/` on a phone or
PC. New to this? Start from [Getting started](../docs/getting-started.md).

Italian: [README.it.md](README.it.md).

- One Docker container, data in a Docker volume (SQLite database + recording files).
- Every request needs a personal token. A device gets its own when it is connected with a code; the server
  stores only hashes.
- Image: `ghcr.io/polentalabs/lifttracker-backend` (amd64 and arm64), built by CI.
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
4. Open `http://<NAS address>:8000/` and write your name: the first profile is yours, and you are the
   administrator. On a server that others can reach before you do (rented, not at home) set
   `LIFTTRACKER_SETUP_CODE` in `.env` first: the page then asks for it.
5. Connect the phone: **Settings → Devices → Connect a device**, then point its camera at the QR code.
   Other people are added on the same page.

The command line does the same and more, for example when every device is lost:
`docker compose exec backend lifttracker-admin create-user alice`, `create-token alice --label pc`,
`revoke alice` (all tokens) or `revoke alice --label phone`, `list-users`, `list-tokens alice`. A token (`lt_…`) is
printed **only once** and can be typed where the app asks for a code. On Synology without SSH, open the container
→ Terminal → Create → `bash`, and leave out `docker compose exec backend`.

### TrueNAS SCALE 24.10 or later

1. **Datasets → Add Dataset** under your pool, name `lifttracker`, preset *Apps*.
2. **Apps → Discover Apps → ⋮ (top right) → Install via YAML**, name `lifttracker`,
   and paste (replace `tank` with your pool name):

   ```yaml
   services:
     backend:
       image: ghcr.io/polentalabs/lifttracker-backend:latest
       pull_policy: always
       restart: unless-stopped
       user: "568:568"
       cap_drop: [ALL]
       security_opt: ["no-new-privileges:true"]
       read_only: true
       tmpfs: [/tmp]
       ports:
         - "8000:8000"
       volumes:
         - /mnt/tank/lifttracker:/data
   ```

   User 568 is TrueNAS's `apps` user, which owns datasets created with the *Apps*
   preset.
3. Open `http://<NAS address>:8000/healthz` from a device at home: it must answer
   `{"status":"ok"}`.
4. Open `http://<NAS address>:8000/` and create your profile, as in steps 4 and 5 above. The command line is in
   **Apps → lifttracker → Workloads → Shell** (the `>_` icon).
5. Updating: edit the app and save. With `pull_policy: always` that downloads the newest
   `latest` every time; without that line Docker keeps using the image it already has.
   Data stays in the dataset.
6. **Automatic copies:** **Data Protection → Periodic Snapshot Tasks → Add**. Dataset: the
   one mounted on `/data`; Snapshot Lifetime: `1 month`; Schedule: Daily; Save. The server can
   keep running: a ZFS snapshot is taken in one instant and holds the database together with
   its journal, so SQLite opens it as it would after a power cut. This needs all of `/data` in
   one dataset. To go back, stop the app, then **Datasets → (dataset) → Manage Snapshots →
   Rollback** (everything saved later is lost), then start it. Snapshots live on the same
   disks: for a copy that survives a broken pool, add a **Replication Task** to another one.

**Updating:** `docker compose pull && docker compose up -d` (Container Manager:
Project → Action → Build / Update image). The exercise animations are not part of the image: the server downloads them from GitHub
into `/data/animations`, about 1 GB the first time and then only the new and changed ones, while it is already in use.

**Backup:** the data lives in the Docker volume `lifttracker_lifttracker-data`. Back
up the NAS's Docker volumes folder, or copy it out with
`docker compose cp backend:/data ./backup`. The folder `animations` can be left out: the server downloads it again.

## Assistant inside the app

Optional: a chat, by typing or by voice, that reads a person's training and proposes routines, also from the picture of one on paper,
and takes feedback on the app for the administrator
(contract and protections: [`docs/assistant.md`](../docs/assistant.md)). Whoever runs the server pays for it.

1. In the [Claude Console](https://platform.claude.com/) create a workspace only for liftTracker and give it a monthly spend limit.
2. Create an API key in that workspace. Write it only in the `.env` file next to `compose.yaml` (on TrueNAS, in the environment of the
   app), as `LIFTTRACKER_AI_KEY`. Never put it in the app, in a chat or in a repository.
3. Restart the backend. It must be able to reach `api.anthropic.com`.
4. The administrator finds the chat in **Routines**. For anyone else, switch it on in **Settings → People on this server**,
   where the use of the month is shown. Each person agrees before anything is sent.

By default a person can use 5 USD a month and the whole server 20 USD: `LIFTTRACKER_AI_PERSON_USD` and `LIFTTRACKER_AI_SERVER_USD`
change that. `LIFTTRACKER_AI_MODEL` chooses a cheaper model. Voice in a browser needs an `https` address.

### Only the way to the AI

A server that others reach from the internet can stay in a closed Docker network, so that it cannot go out to the internet
or to your home network. To give it the assistant and nothing else, add a small relay. Inside the closed network it answers to the name `api.anthropic.com` and
passes on only connections to that address. It sees no messages and no key: they are encrypted between the backend and the AI.

```yaml
services:
  backend:
    environment:
      LIFTTRACKER_AI_KEY: ${LIFTTRACKER_AI_KEY:-}
    networks: [closed]

  way-to-ai:
    image: nginxinc/nginx-unprivileged:stable-alpine
    restart: unless-stopped
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    mem_limit: 64m
    pids_limit: 50
    configs:
      - source: way-to-ai
        target: /etc/nginx/nginx.conf
    networks:
      closed:
        aliases: [api.anthropic.com]
      out: {}

configs:
  way-to-ai:
    content: |
      worker_processes 1;
      pid /tmp/nginx.pid;
      error_log /dev/stderr warn;
      events { worker_connections 64; }
      stream {
        resolver 1.1.1.1 9.9.9.9 ipv6=off;
        map $$ssl_preread_server_name $$destination {
          api.anthropic.com api.anthropic.com:443;
          default "";
        }
        server {
          listen 443;
          ssl_preread on;
          proxy_connect_timeout 10s;
          proxy_timeout 300s;
          proxy_pass $$destination;
        }
      }

networks:
  closed:
    internal: true
    enable_ipv6: false
    driver_opts:
      # Without it the app still reaches the machine that runs Docker.
      com.docker.network.bridge.inhibit_ipv4: "true"
  out: {}
```

Something else must let people in, for example a tunnel container in both networks. Use a key of its own for such a server, with its own spend limit.

## MCP server (for an AI assistant)

The backend also serves an [MCP](https://modelcontextprotocol.io) server at
`/mcp` (contract: [`docs/mcp.md`](../docs/mcp.md)). An AI assistant can then list your
workouts, read sets and exercise history, decode your sensor recordings and, from
version 0.3, search the exercise catalog, read your gym's equipment and write
routines. A routine written by the assistant waits for your approval unless you turn
on direct changes in your profile. It uses the same kind of tokens as the app and sees
only that token's user.

On a server at home connect to it from a program on the same network, such as Claude Code on a PC (steps below). The chats of Claude
and ChatGPT send their requests from the internet, so they cannot reach it.

**On a server with a public HTTPS address** set `LIFTTRACKER_PUBLIC_URL` to that address, for example
`https://lift.example.org`, and start it again. Each person can then connect their own assistant: **Settings → AI assistant**
shows the address to give it and where. The assistant sends them back to liftTracker, where they choose whether it may
change data and read health data. It sees only the data of who connected it, and is disconnected from **Devices**.
What it reads goes to the company that runs it. Which assistants can do it:
[`docs/mcp.md`](../docs/mcp.md), "Connecting with a sign-in".

With Claude Code at home:

1. Update the backend to version 0.3 or later (TrueNAS: **Apps → lifttracker →
   Update**, or `docker compose pull && docker compose up -d`).
2. Create a token just for Claude, so you can revoke it on its own (in the app's
   shell, as in the install steps):

   ```sh
   lifttracker-admin create-token <name> --label claude-pc --ai
   ```

   `--ai` marks what the token writes as written by an assistant. Add `--read-only`
   for a token that can look but not change anything.

3. On the PC, in PowerShell, register the server for your Windows user (replace the
   address and the token):

   ```powershell
   claude mcp add --transport http --scope user lifttracker http://<NAS address>:8000/mcp --header "Authorization: Bearer lt_..."
   ```

   `--scope user` keeps the token in your user profile (`%USERPROFILE%\.claude.json`),
   outside any repository. Never put it in a `.mcp.json` file inside the liftTracker
   folder: the repository is public.
4. Start `claude` and type `/mcp`: `lifttracker` must show as connected. Then ask, for
   example, "list my liftTracker workouts of this week".

From version 0.39 the server also gives every assistant the
[rules for writing routines](src/lifttracker_backend/routine_guide.md): rests, supersets, warm-ups, loads. What holds only
for you goes in the notes of the assistant, in the app.

To stop access: `lifttracker-admin revoke <name> --label claude-pc`.

From version 0.36 the app prepares the command of step 3 by itself, without the shell: **Settings → AI assistant**. It disconnects from **Devices**, like any device. A coach's assistant can also
work for the people who accepted that coach, one at a time (see "For a coach" in [`docs/mcp.md`](../docs/mcp.md)).

One assistant for two athletes: create an `--ai` token for each user and register the
server once per token under different names (`lifttracker-anna`, `lifttracker-bruno`).
The assistant then works on either person's data from the same PC, and the name of the
server says whose data a tool touches.

With such a token the assistant reads everything, proposes routines (you approve them in
the app) and can correct a logged workout or the gym's equipment directly; every
correction is kept with the previous copy (`list_changes`) so it can be undone.

From version 0.18 the assistant also has what a coach needs: a summary to start from
(recent weeks, what is ready for more load, what it does not know yet), notes that last
between conversations (goals, limitations, decisions), comments on a workout, and small
changes to a routine. In Claude Code the ready-made requests `weekly_review` and
`next_block` appear among the `/` commands of the server.

## A second server for friends

You can keep your data on a server at home and still share workouts with friends on another liftTracker server they can
reach. Yours sends copies there and shows you their workouts. It opens every connection itself, so it stays closed.

1. On your server set `LIFTTRACKER_COPY_URL` to the address of the other one, for example `https://lift.example.org`,
   and start it again.
2. On the other server, in your profile: **Settings → Devices → Connect a device**. Note the code.
   In **People** turn on sharing with the group.
3. On your server: **People → Copy to another server**, and write the code there.

Copied: finished workouts with heart rate and notes, treadmill sessions, routines, your exercises and your gym. Never
weight, measurements, sleep or other health data, nor how you felt. Each person of your server decides for themselves.
Your friends appear in **People** of your
own server. To stop, use the same page; what was already copied is deleted on the other server.

## HTTPS (to install the web app and use it offline)

Browsers only install a web app, and only let it work with no network, over HTTPS.
You can get a real certificate without opening any port to the internet:

1. Get a domain name you control (a few euros a year), or a free dynamic DNS name
   whose provider supports DNS validation.
2. Run a reverse proxy on the NAS next to the backend (Caddy, Traefik or Nginx Proxy
   Manager) and let it request a Let's Encrypt certificate with the **DNS challenge**:
   the certificate authority checks a DNS record, not your server, so nothing is
   exposed.
3. Point the name (for example `gym.example.org`) to the NAS's **private** address,
   either on your router's local DNS or as a public DNS record with the private
   address. The proxy forwards to `http://<NAS>:8000`.
4. Open `https://gym.example.org/` at home, or from outside through your VPN.

The name of the certificate appears in public certificate logs; the server stays
unreachable from outside. Without HTTPS the web app still works in a browser tab at
home.

**Away from home without the VPN.** Once a phone has opened the app at the HTTPS address, it opens there also with the server
out of reach: workouts are recorded on the phone and sent when it is back on the home network with the app open. The server
stays closed to the internet. Not available without the server: health, animations not kept by the phone, the assistant.

**Moving a phone from the `http` address to the new one.** The app keeps its data on the phone by address, so do it at home:

1. Finish the workout in progress, open the app and wait until **Settings → Data and copies** says "Up to date" with nothing to send.
2. Android or iPhone app: in the app's settings, **Server**, change only the address and save. The token stays the same.
   In a browser: open the new address and connect it with a code, then add it to the Home Screen.
3. Leave the app open for a minute, so that it downloads your history. Then try it once in airplane mode.

## Security

- The web app's own files are served without a token (they hold no data); everything
  under `/api` and `/mcp` needs one. The sign-in of assistants gives one only after the person's yes.
- Keep the port reachable **only from your home network**. Do not forward it on the
  router.
- To reach it from outside, use a VPN (WireGuard, Tailscale) or an HTTPS tunnel
  (Cloudflare Tunnel, Tailscale Funnel) in front of it, never plain HTTP on the
  internet. The token is required anyway, but without HTTPS it travels in clear.
- If a phone is lost, disconnect it at once from another device: **Settings → Devices**. The list
  also shows when each one was last used: disconnect the ones nobody uses any more.
- Until the first profile exists, whoever opens the page first creates it. At home that is you; elsewhere set
  `LIFTTRACKER_SETUP_CODE`.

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
(default `/data`), `LIFTTRACKER_MAX_RECORDING_MB` (default 200), `LIFTTRACKER_SETUP_CODE` (default none),
`LIFTTRACKER_COPY_URL` (optional: see "A second server for friends"), `LIFTTRACKER_PUBLIC_URL` (optional: see "MCP server"),
`LIFTTRACKER_IPHONE_APP` (optional: the page that installs the iPhone app, for invitations), `LIFTTRACKER_AI_*` (optional: see "Assistant inside the app") and
`LIFTTRACKER_WEBHOOK_URL` (optional: where to send events for home automations, see
[`docs/automations.md`](../docs/automations.md)).
