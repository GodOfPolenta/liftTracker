# 0001. Record architecture decisions

Date: 2026-11-30 · Status: Accepted

## Context

The code is written mostly by AI agents working in separate branches and sessions.
They need a durable, reviewable record of why things are the way they are.

## Decision

Decisions that are costly to reverse are recorded as short ADRs in `docs/adr/`,
numbered sequentially. An ADR is never rewritten after acceptance; a new ADR
supersedes it.

## Consequences

Agents read `docs/adr/` before proposing alternatives to existing choices.
