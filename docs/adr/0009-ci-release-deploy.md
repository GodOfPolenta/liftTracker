# 0009. CI, releases and deployment

Date: 2026-11-30 · Status: Accepted

## Decision

- **CI:** GitHub Actions on every PR, one job per area, filtered by path. Each area
  adds its job when its code lands: firmware (PlatformIO build), android (ktlint,
  detekt, JVM tests of `:core`, APK build), tools (ruff, pytest, golden tests), backend
  (ruff, pytest), case (export STL without errors). Repository-wide checks: Markdown
  lint, workflow lint, secret scanning.
- **No self-hosted runners**: the repository is public and pull requests from forks
  could execute code on them.
- **Releases** on tag `vX.Y.Z`: signed APK (keystore in GitHub Secrets, stable signing
  key so Obtainium can update), factory firmware `.bin` flashable with esptool or a web
  flasher, case STL/3MF, backend image on GHCR tagged `vX.Y.Z` and `stable`.
- **Changelog:** GitHub generated release notes, grouped by PR labels
  (`.github/release.yml`).
- **Dependencies:** Dependabot for GitHub Actions, Gradle, Python and Docker
  (PlatformIO updated by hand).
- **Deploy:** pull-based. The self-hosted server periodically pulls the `stable`
  image (Watchtower-like updater or a scheduled `docker compose pull && up -d`), backs
  up the database and runs migrations at startup. GitHub never needs to reach the
  server.

## Consequences

The maintainer's server stays unreachable from the internet; releases are the only
deployment trigger.
