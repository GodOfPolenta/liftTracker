# Cardio machines over Bluetooth

Contract version: **0.1** · Status: draft

How the apps recognise a cardio machine, what they read from it and what they let the user change (ADR 0028).
`treadmill.md` holds everything that is special to a treadmill (belt, incline, heart rate range); what it says about
connection, recording, heart rate source and saving holds for every machine unless this page says otherwise. The rules
are pure code in `:core` and `ios/Core`, with the same tests.

**Tried on a real machine: only a treadmill.** Everything else follows the published standards and is tested with
constructed messages.

## Kinds

| `kind` | Machine | "Cadence" means |
| --- | --- | --- |
| `treadmill` | Treadmill | not used |
| `bike` | Exercise bike, spin bike, air bike, bike trainer | Pedal turns per minute |
| `elliptical` | Elliptical, cross trainer | Steps per minute |
| `rower` | Rowing machine | Strokes per minute |
| `climber` | Stepper, stair climber | Steps per minute |

## Protocols

Only open standards of the Bluetooth SIG. The app takes the first of these services the machine has:

| Service | Data | Gives |
| --- | --- | --- |
| Fitness Machine `1826` | See "Kind of a fitness machine" | Everything below, and commands |
| Cycling Power `1818` | `2a63` | `bike`: power, and cadence when the sensor counts the turns of the crank. No commands |
| Cycling Speed and Cadence `1816` | `2a5b` | `bike`: cadence. No commands. A sensor that counts only the wheel gives nothing: its speed needs the size of the wheel |

Protocols of single brands and ANT+ are left out (ADR 0028).

### Kind of a fitness machine

Each kind has its own data characteristic. One is followed, chosen when the services are known:

1. the kind the machine advertises (service data of `1826`: a flags byte, then the type; its bytes are OR-ed, because some
   machines swap them or send one; the flags byte is not part of it), when its characteristic is there. Type bits: 0 treadmill, 1 elliptical, 2 and 3 climber, 4 rower, 5 bike;
   of several bits the first one in the order below counts;
2. otherwise the first characteristic found, in this order. The bike is last: consoles made for many machines often have it as well.

| Characteristic | Kind | Flags | Fields in order (bit that announces them) |
| --- | --- | --- | --- |
| `2acd` | `treadmill` | 16 bit | As before |
| `2ace` | `elliptical` | **24 bit** | speed (0, inverted), average speed (1), distance (2), step rate and its average (3), stride count (4), elevation gain + and − (5), incline and ramp (6), resistance (7), power (8), average power (9), energy (10), heart rate (11), MET (12), elapsed (13), remaining (14); bit 15 is the direction |
| `2ad1` | `rower` | 16 bit | stroke rate u8 in 0.5 and stroke count u16 (0, inverted), average stroke rate u8 (1), distance (2), pace u16 in s per 500 m (3), average pace (4), power (5), average power (6), resistance (7), energy (8), heart rate (9), MET (10), elapsed (11), remaining (12) |
| `2acf` | `climber` | 16 bit | floors and step count, both u16 (0, inverted), step rate u16 (1), average (2), elevation gain u16 (3), energy (4), heart rate (5), MET (6), elapsed (7), remaining (8) |
| `2ad0` | `climber` | 16 bit | floors u16 (0, inverted), step rate u16 (1), average (2), elevation gain u16 (3), stride count u16 (4), energy (5), heart rate (6), MET (7), elapsed (8), remaining (9) |
| `2ad2` | `bike` | 16 bit | speed (0, inverted), average speed (1), cadence u16 in 0.5 (2), average cadence (3), distance (4), resistance (5), power (6), average power (7), energy (8), heart rate (9), MET (10), elapsed (11), remaining (12) |

Speed u16 in 0.01 km/h, distance u24 in m, power s16 in W; energy, heart rate, MET and times as on the treadmill.
A message shorter than its flags say is dropped; bytes left over are ignored.

- **Resistance has two sizes.** Machines send it as s16, later editions of the standard say u8. The app counts the bytes: when the
  message is exactly as long as with u8, it is u8, otherwise s16. An s16 is in units of 1 on bike and rower, 0.1 on the elliptical; a u8 is
  taken as it is. A value above the highest level the machine declares, whose tenth is within the range, is divided by 10.
- **Pace of a rower** becomes a speed (500 / pace). A pace of 0 or 65535 is a speed of 0.
- `65535` (u16) and `-1`/`32767` (s16) are not taken out: no machine is known to send them in the fields used here, except as said above.

### Cadence from a crank counter

`2a63`: flags u16, power s16, then skip 1 byte (bit 0), 2 (bit 2), 6 (bit 4); with bit 5, turns u16 and time of the last turn u16.
`2a5b`: flags u8, skip 6 bytes (bit 0); with bit 1, the same two. The time is in 1/1024 s; both wrap at 65536.
Cadence = turns × 60 × 1024 / time between two messages in which both have changed. Until a new turn arrives the last value holds, for 3 s; then it is 0.
The first message gives none, and a result above 250 is dropped.

## What the app finds out by itself

Nothing is asked of the user, and there is no setup:

- **What can be read** is what arrives. The screen shows a value once the machine has sent it, and never an empty one. On a treadmill
  the four values are always there, as before.
- **What can be changed** is shown when three things are true: the machine declares it (`2acc`), declares a usable range, and has never
  answered "not supported" to it. That answer is remembered for the machine, and the control goes away with a line that says to use the console.
- A command another answer refuses, or without an answer in 5 s, is told in a line; the control stays.
- The value shown is what the machine reports, not what was asked.

The app never sends a trial command: a machine moves only when the user presses.

## Commands

| Kind | Commands |
| --- | --- |
| `treadmill` | Start, stop, incline by heart rate: `treadmill.md`. Nothing here is offered |
| `bike`, `elliptical`, `rower`, `climber` | Resistance, by hand. No start, no stop: they stand still when the person does |

**Resistance.** Range `2ad6`: lowest, highest (s16) and step (u16), in 0.1. Usable when highest > lowest and step > 0. Two buttons change it by one step of the app:
the machine's step, at least 1, or a twentieth of the range rounded down to a multiple of the machine's step when that is more (16 levels: 1; 0 to 100: 5). The result is rounded to the machine's step, counted from the lowest, and stays in the range.

- It starts from the value the machine reports, but for 5 s after an accepted command from that one, since the report may lag; when it reports none, from the last one accepted on this connection; with neither, the first press on
  either button sends the lowest level.
- One command at a time: the buttons wait for the answer.
- Sent as `0x04` and the level as s16 little-endian in 0.1. A machine that reads only one byte gets the same level up to 25.5.
- Available also before the recording starts.

Power targets, simulated climbs and a heart rate range held with the resistance are not offered yet.

## Recording

As in `treadmill.md`, "Automatic recording", with "the belt moves" read as **the person moves**:

- moving: a speed of at least 0.1 m/s, a cadence of at least 1 per minute, or a power of at least 5 W, in the last 5 s;
- still: the values known say none of these; a machine last seen still stays still;
- anything else is unknown, and neither starts nor ends a session.

"Stop and save" and the ticked set end and save the session as on the treadmill, without any command and without the warning about the belt. The watch asks first there too. Home
automations get no event: those of `automations.md` are of the treadmill only.

The last machine of each kind is remembered. Opened for an exercise (`app-host.md`, `machineOpen`), the screen connects by itself to the last machine of
that kind; opened from the settings, to the last one used. With none remembered it waits for the user to search and choose.
What is recorded is the machine that was connected, whatever exercise it was opened for.

## Exercises with a machine

The web app offers the recording on the catalog's exercises for these machines, and on the user's own exercises logged by time or distance that are
named after one of them, in Italian or English. An older app without `machineOpen` offers only the treadmill.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version |
