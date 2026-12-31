# 0044. One invitation for the profile, the gym and the group

Date: 2026-12-31 · Status: Accepted, on trial

## Context

Whoever wanted somebody in had to add the person, give a code, then put them in a group so that they saw the gym: three steps, one person at a time. A gym with a server of its own
wants a sign on the wall. A friend wants a link. Tomorrow one server might hold many gyms that know nothing of each other, looked after by different people.

| Question | Choice | Why |
| --- | --- | --- |
| One invitation or one for each thing | **One link and QR code, which gives a profile and, if chosen, a gym and a group** | Whoever is invited reads one page and answers once |
| What the link holds | **The address of the server and a secret of 128 bits, never the gym** | What it gives can change while the sign hangs. There is nothing to guess and nothing to type |
| The secret on the server | **In clear** | A sign must be printed again as it was. It only opens what the invitation gives, for a limited time and number of people |
| What accepting gives | **An ordinary code that connects one device** | The way in stays one, for the browser and the apps |
| How the gym reaches people | **By name of the person, in `gym_people`, without a group** | People of a gym do not know each other, and a group exists to see each other |
| Consent | **One yes. Only the group can be left out** | A profile is needed to use anything, and a gym shows nothing of the person |
| Somebody who lost the phone | **A new code from another device or from who invited, never by name** | Anybody can write a name |
| Who invites | **The administrator, checked in one place** | The owner of a gym can be added there later |

## Decision

- An invitation is for one person (once, 7 days) or for several (90 days, 100 people, both can change without a new QR code). It can be closed.
- A new person gets no group unless the invitation gives one. Equal names get a number.
- Whoever has a profile there keeps it and gets only what is missing. Whoever keeps their workouts elsewhere can take a copy of the gym into their app.
- Whoever invited can take back what the invitation gave. The profile stays.

## Consequences

- Before a server is opened to strangers it still needs a limit on the space per person, and a text on privacy written by whoever runs it.
- Installing the app breaks the path: the page keeps who accepted and gives a new code when it is opened again.
- `lifttracker://join` needs new versions of the phone apps. Older ones ignore it; the browser and the code always work.
