# 0010. Licensing

Date: 2026-11-30 · Status: Accepted

## Context

The project is public and self-hostable. The maintainer does not want others to take
the code, close it and sell it as a product or a hosted service.

## Decision

- Software (Android app, firmware, tools, backend) and documentation: **GNU AGPL v3.0 or later** (`AGPL-3.0-or-later`).
- Hardware design files in `hardware/` (case sources and exports, wiring diagrams,
  bill of materials): **CERN-OHL-S-2.0**, the strongly reciprocal open hardware
  licence, which plays the same role for hardware as the AGPL does for software.
- Bundled third-party data keeps its own license (`free-exercise-db`: Unlicense /
  public domain). Third-party exercise media are never bundled (see `CLAUDE.md`).
- Source files carry an `SPDX-License-Identifier` header.
- Dependencies must be compatible with the AGPL.

## Consequences

The AGPL does **not** forbid commercial use. It forces anyone who distributes the
software, or lets users interact with a modified version over a network (e.g. a hosted
backend or MCP server), to publish their complete source under the same license. This
removes the incentive to build a closed commercial product on top of liftTracker while
keeping the project open source (OSI-approved). A license that forbids commercial use
outright (e.g. PolyForm Noncommercial) was considered; the maintainer chose the AGPL.

Accepting external contributions keeps the copyright split among contributors, so a
future license change would need their consent. No CLA is required for now.
