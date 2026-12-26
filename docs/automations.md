# Events for home automations

Contract version: **0.1** · Status: draft

liftTracker can tell another system on your network what is happening: a workout began, the
treadmill is about to be used, its belt is still again (ADR 0023). What to do with that is up to
you: a smart plug, a fan, lights, music, a notification. Nothing in the apps knows which system
listens, and everything works the same when none does.

## How it works

1. The apps send the name of an event to the backend (`POST /api/v1/events`, `api.md`).
2. The backend passes it on as an HTTP `POST` to the one address in its environment variable
   `LIFTTRACKER_WEBHOOK_URL`. Without that variable events are accepted and dropped.
3. Anything that accepts a webhook can listen: Home Assistant, Node-RED, n8n, a script.

The request has `Content-Type: application/json` and this body:

```json
{"event": "treadmill.opened", "user": "alice", "at": "2026-12-26T18:02:11+00:00"}
```

`user` is the name of the token's user on the backend, `at` the time of the server.

| Event | When | Sent by |
| --- | --- | --- |
| `workout.started` | A workout is started | Web app |
| `workout.ended` | The workout in progress is finished or discarded. Not when an old one is corrected | Web app |
| `treadmill.opened` | The treadmill screen is opened and no treadmill is connected: **before** the app can connect, so its power can be turned on | Android and iPhone app |
| `treadmill.started` | The belt begins to move, whoever started it, while the app is connected | Android and iPhone app |
| `treadmill.stopped` | The belt moved, the machine now reports it still, and no session is being recorded any more. A short stop within a session sends nothing | Android and iPhone app |

## Rules

- **An event is sent once, at once, and never again.** Without a network, or with the listener
  down, it is lost: an old "turn it on" that arrives an hour later would be worse than none.
  Do not count events; workouts and sessions are read from the API.
- Two events close together may arrive in the wrong order on a slow network.
- **Missing means unknown.** `treadmill.stopped` is not sent when the app lost the link or was
  closed before it saw the belt still. No listener may take the silence for a still belt.
- **Events only go out.** Nothing that listens can start, stop or change the treadmill through
  liftTracker. The belt starts only with a press on the treadmill screen (`treadmill.md`).
- An event carries no training data: no loads, heart rate or distances.
- Only a read-write token of the user sends events, never an assistant's: an event may
  switch something on.
- The address is a secret when whoever knows it can trigger something (a Home Assistant
  webhook works like that). It stays in the server's environment and is never logged.

## Example: the treadmill's smart plug with Home Assistant

**Why.** A treadmill left on standby all day uses power, and turning on its plug by hand before
every walk is one step too many. So opening the treadmill screen turns the plug on, the
treadmill boots, and the app, which goes on looking for it, connects. After the walk the
machine lowers its incline and resets; only then does the plug go off.

**Safety, before you copy it.** Cutting the power under someone who is walking can make them fall.

- The app may be closed while somebody starts the belt again from the console. So the automation also asks the plug how
  much power is drawn, and leaves it on unless that is clearly the standby level.
- With a plug that does not measure power, automate only the turning on.
- Check that the plug is rated for the treadmill's peak current, that the machine may be
  switched off at the plug, and that it does **not** move by itself when power comes back.
- The safety key stays in use. This is a convenience, not a safety system.

### 1. Home Assistant

Settings → Automations & scenes → Create automation → ⋮ → Edit in YAML. Replace the webhook
id with a long random text of your own, and the two entities with those of your plug.

```yaml
alias: Treadmill plug
description: On when the treadmill screen opens, off when the treadmill is done and at rest
mode: restart
triggers:
  - trigger: webhook
    webhook_id: CHANGE-ME-to-a-long-random-text
    allowed_methods: [POST]
    local_only: true
conditions:
  # Checked before "restart": other events do not interrupt the wait below.
  - condition: template
    value_template: >-
      {{ trigger.json.event in
         ['treadmill.opened', 'treadmill.started', 'treadmill.stopped'] }}
actions:
  - choose:
      - conditions: "{{ trigger.json.event == 'treadmill.opened' }}"
        sequence:
          - action: switch.turn_on
            target:
              entity_id: switch.treadmill_plug
      - conditions: "{{ trigger.json.event == 'treadmill.stopped' }}"
        sequence:
          # Time for the incline to go down and the machine to reset, or for a second walk.
          - delay: "00:03:00"
          # At rest, and still so half a minute later. Not within half an hour: the plug stays on.
          - wait_template: "{{ states('sensor.treadmill_plug_power') | float(9999) < 15 }}"
            timeout: "00:30:00"
            continue_on_timeout: false
          - delay: "00:00:30"
          - condition: numeric_state
            entity_id: sensor.treadmill_plug_power
            below: 15
          - action: switch.turn_off
            target:
              entity_id: switch.treadmill_plug
```

- **15 W is a guess.** Look at your plug's power with the treadmill on and still, then with the
  belt moving slowly and nobody on it, and choose a value just above the first.
- **3 minutes** must be longer than your machine takes to lower the incline and reset.
- A new `treadmill.opened` or `treadmill.started` during the wait cancels the turning off
  (`mode: restart`). If the screen is then left without a walk, the plug stays on.
- The plug's own switch in Home Assistant keeps working as before.

### 2. The backend

Add the variable to the container (`.env` next to `compose.yaml`, or the `environment:` of the
app's YAML on TrueNAS) and restart it:

```yaml
    environment:
      LIFTTRACKER_WEBHOOK_URL: "http://<Home Assistant address>:8123/api/webhook/<your webhook id>"
```

`<your webhook id>` is the text chosen in step 1. The backend and Home Assistant have to be on the
same network, because of `local_only`. Use the IP address if the name is not found from inside
the container.

### 3. Try it without walking

From Windows (PowerShell), with a read-write token of yours:

```powershell
Invoke-RestMethod -Method Post -Uri "http://<server address>:8000/api/v1/events" `
  -Headers @{ Authorization = "Bearer lt_..." } -ContentType "application/json" `
  -Body '{"event": "treadmill.opened"}'
```

It answers `forwarding: True` when the variable is set, and the plug turns on. If it does not,
the server's log says when an event could not be delivered, and the automation's **Traces** in
Home Assistant show what it did.

## Other ideas

- `workout.started` and `workout.ended`: lights, fan or music of the training room.
- `treadmill.started`: a fan in front of the treadmill; `treadmill.stopped`: off again.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version: five events, one webhook, example of the treadmill plug |
