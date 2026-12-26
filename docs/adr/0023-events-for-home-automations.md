# 0023 – Events for home automations through one webhook

- Status: Accepted
- Date: 2026-12-26

## Context

Some things around a workout belong to the home, not to the app: the smart plug of the treadmill
has to be on before the app can connect and off after the machine has reset. People use
different systems for that, and most use none. The app must not depend on any of them.

| Option | Why not, or why |
| --- | --- |
| The app controls the plug itself | One integration per brand and system, with credentials in the app |
| An integration for one home automation system | Useful only to its users, a second project to maintain |
| MQTT | Needs a broker and a client library; a webhook can feed a broker where one exists |
| Android broadcasts for automation apps | Android only; the web app on other phones and PCs could not take part |
| The phone calls the webhook | The address on every device, and a web page may not call another server |
| Only the plug's power reading, without the app | Can turn off, cannot know when to turn on |
| **The backend calls one webhook** | One setting in one place, already reached by every client, understood by nearly every system |

## Decision

- The apps send the name of an event to the backend, which passes it to the one address in
  `LIFTTRACKER_WEBHOOK_URL` (`automations.md`). No screen and no setting in the apps.
- Events are sent once and never queued or repeated.
- They only go out. The belt still starts only with a press on the treadmill screen (ADR 0021).
- `treadmill.stopped` needs a belt that the machine itself reports still. When in doubt nothing
  is sent, so that power stays on.
- The address comes from whoever runs the server, not from its users: a server that called
  addresses typed in by its users could be used to reach its own network. A hosted server for
  many people would need a per-user setting with such checks; that is a later decision.

## Consequences

- Without a backend, or away from it, there are no events.
- Switching power off safely stays the job of the automation, which should check the power drawn
  by the plug; the example does.
