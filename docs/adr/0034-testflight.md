# 0034. iPhone and Apple Watch apps through TestFlight

Date: 2026-12-28 · Status: Accepted · Extends [0022](0022-iphone-and-apple-watch.md)

## Context

ADR 0022 kept the paid developer programme out: the app was signed at home, on a Mac, for 7 days. That does not work for people who
have no Mac, nor for friends who want to try the app. A membership of the programme lets Apple's TestFlight distribute the app to
them, watch app included, and GitHub's Mac runners can do what a Mac would.

## Decision

- **TestFlight, not the App Store**, for now. The free way of ADR 0022 stays for who builds the app alone.
- **Signed by Apple's cloud certificate.** The workflow `testflight.yml` archives the app without signing, then Xcode's own tools sign it with an
  App Store Connect key. No certificate or profile is stored anywhere, no Apple Account or password enters GitHub.
- **The key is a secret of the GitHub environment `testflight`**, which only `main` can use. It has the role Admin, the only one that
  Apple allows to sign this way, so no other workflow gets it.
- **Started by hand.** A version that reaches testers is a decision of the maintainer, as a release is.
- **The same archive in every check.** `ios.yml` makes it with the same script, so only signature and upload are left to the workflow.

## Consequences

- The membership costs money every year; when it ends, TestFlight stops.
- A build lasts 90 days: one has to be sent at least every three months.
- The first build of every version waits for Apple's review before people outside the team get it.
- The name of the member is shown to the testers.
