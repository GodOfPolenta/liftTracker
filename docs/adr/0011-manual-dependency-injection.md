# 0011. Manual dependency injection instead of Hilt

Date: 2026-11-30 · Status: Accepted · Supersedes the DI row of [0004](0004-android-libraries.md)

## Context

ADR 0004 chose Hilt. With Android Gradle Plugin 9 (built-in Kotlin support) the Hilt
Gradle plugin and annotation processing add build complexity, and the app's object graph
is still small (one database, a few repositories, view models).

## Decision

Use manual constructor injection: an `AppContainer` created by the `Application` holds
the singletons (database, repositories) and view models get their dependencies through
`viewModelFactory { initializer { … } }`. No DI framework.

## Consequences

Fewer plugins and generated code, faster builds, code that is easy for agents to follow.
If the graph grows enough to make the container hard to maintain, revisit with a new ADR
(Hilt or Koin).
