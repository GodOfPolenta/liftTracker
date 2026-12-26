# 0024. First run in the browser and pairing with a code

Date: 2026-12-26 · Status: Accepted

## Context

Installing the server needed a shell inside the container to create a user, and every device
needed a 46-character token copied by hand. That is fine for who wrote the project and a wall for
anyone else, above all on a phone. More people are expected to install it.

## Decision

1. **The first profile is made in the browser.** While a server has no user at all, its web app asks
   for a name and creates the first one, who becomes the administrator. From then on that endpoint is
   closed for good. A server that can be reached by strangers before its owner opens it sets
   `LIFTTRACKER_SETUP_CODE`, and the page asks for it.
2. **Devices are paired with a code**, shown by a device already connected, as a QR code and as eight
   characters to type. A code works once, for 10 minutes. The device gets its own token, as before:
   tokens stay the only credential of the API (golden rule 7), people just stop seeing them.
3. **The QR code is a normal web address** of the user's own server, with the code after the `#`, so it
   is read by the phone's camera and never reaches a server log. No camera permission and no scanning
   library in the apps.
4. **The Android app is opened from that page** through its own link
   (`lifttracker://pair?server=…&code=…`). The address of the server differs for everyone, so verified
   links to a web domain are not possible. The app shows the address and asks before it connects:
   any page could make such a link, and health data go to the server it names.
5. **People are added by the administrator** in the web app, with a code that lasts a day. Devices are
   listed, and can be disconnected, by the person they belong to.
6. The command line stays, for tokens of assistants and for who loses every device.

Passwords and passkeys were considered. A password is one more thing to choose, store and protect;
passkeys need HTTPS and a stable name, which a server at home often does not have.

## Consequences

- Whoever holds a valid code can enter as that person: codes are short-lived, work once, are stored as
  hashes, and wrong attempts are limited.
- Until the first profile exists, the first person who opens the page owns the server. This is how most
  self-hosted software starts, and the reason for `LIFTTRACKER_SETUP_CODE`.
- On an iPhone the app added to the home screen does not share its storage with Safari, so it is
  connected by typing the code in it.
- The web app draws the QR code itself (`web/src/lib/qr.ts`), to keep having no other dependency.
