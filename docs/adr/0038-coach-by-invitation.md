# 0038. A coach by invitation, without a group

Date: 2026-12-30 · Status: Accepted

## Context

A coach was only the coach of a group, chosen by the administrator (ADR 0025). Two people who agree between themselves had to ask the administrator for a
group of two and for the choice of the coach, although the one whose data are at stake is neither of the first two.

## Decision

1. **Whoever has a profile can invite someone to be coached**, with a QR code, a link or eight characters. The person reads who invites them, what a coach
   sees and what a coach does, and accepts or not. Nothing is shown to the coach before.
2. **The bond is between the two.** It needs no group and changes in the groups do not end it. Both can end it, at any time. A new start needs a new invitation.
3. **An invitation works once, for seven days**, and can be cancelled. A code for a device lasts minutes because it gives access to whoever holds it. This one gives nothing to
   its holder: whoever accepts it shows their own data. So it may last as long as it takes someone to open a message. One use keeps a forwarded link from
   bringing people the coach did not expect.
4. **Same rights as the coach of a group** (`../api.md`, "Seeing someone else"). A second level was not worth explaining.
5. **The same server for both.** Data stay where they are. An invitation says which server it is from, and an app connected to another one says so.
6. **More than one coach is possible**, as it already was with more groups. Who has one reads it before accepting another.
7. The coach of a group stays as it is, for gyms and trainers who decide it for everybody.

## Consequences

- The administrator does not see these bonds, and taking a trainer off a group does not end those they made by invitation.
- Before the sign-in the page of a link does not say who the coach is, because anyone may have the link.
- Who coaches friends on a second server invites them from the profile there.
