# 0028. Cardio machines through open standards only

Date: 2026-12-27 · Status: Accepted · Extends [0018](0018-heart-rate-and-treadmill-automation.md)

## Context

The apps record a treadmill over the Bluetooth fitness machine service (FTMS). Bikes, ellipticals, rowers and stair
climbers should connect the same way, with as many machines as possible, and the app should work out by itself what a
machine can do.

- FTMS has one data format per kind of machine, a list of what the machine says it can do, and one set of commands. Large apps for
  indoor training connect to any machine that speaks it, and makers are moving to it.
- Many bikes and trainers have only the simpler Bluetooth services of cycling sensors.
- Older machines speak a protocol of their brand. There are dozens, undocumented, and each can only be checked on the real machine.
- ANT+ needs a radio that few phones have.
- A machine may declare a command and refuse it: a treadmill that declares a target speed and rejects it is known.

## Decision

- **Three open standards**: FTMS, Cycling Power, Cycling Speed and Cadence. No brand protocols, no ANT+.
- **Declared, then confirmed by use.** A control is shown when the machine declares it with a usable range, and goes away for good when the machine answers that
  it does not support it. No trial commands, no setup questions.
- **By hand, the resistance only**, on every machine but the treadmill, which keeps its own rules. Of the things that can be set it is the most
  common, and it cannot make a person fall.
- **One screen and one kind of document** for all machines: `lifttracker.cardio/1` gets new kinds and columns. A treadmill session does not change, so an app newer than the server goes on working.

## Consequences

- A machine with a brand protocol does not connect. If somebody has one and can test, a protocol can be added as one more source of the same readings.
- Without the machines at hand, only the reading of the messages and the rules are tested. The Bluetooth test screen shows the raw messages, for reports.
- A heart rate range held with the resistance is left for when it can be tried: the effect of one level differs from machine to machine.
