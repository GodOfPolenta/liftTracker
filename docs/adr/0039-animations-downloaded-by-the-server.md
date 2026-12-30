# 0039. Animations downloaded by the server, only the differences

Date: 2026-12-30 · Status: Accepted

## Context

The animations, about 870 files and 930 MB, were a layer of the server image, above the code. Every update downloaded all of them again, even when none
had changed, and each old image kept a copy.

## Decision

1. **The image holds the index and a list of files with their SHA-256**, made at build time from the commit named in `backend/Dockerfile`.
2. **The server compares the list with `/data/animations` at every start.** It downloads what is missing or changed from the public repository, and once
   everything is there deletes what is no longer listed. This runs in the background, and tries again if it fails.
3. **A file is kept only if its SHA-256 is the one in the image**, so what a server shows is still decided by its version.
4. **A folder of one's own still replaces everything**, and a server without internet gets the files with `lifttracker-admin update-animations`,
   run where there is a connection.

Moving the layer below the code was simpler, but one new animation, or an update of the base image, would still download everything. Docker compares layers, not files,
and downloads again every layer above the first one that differs.

## Consequences

- An update downloads the code and the animations that changed.
- A new server has no animations for the first minutes. The rest of the app works.
- The server contacts GitHub (`../privacy.md`).
- The animations are in the data folder, so in its backups, where they can be left out.
