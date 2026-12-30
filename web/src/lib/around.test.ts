// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Around, byLast, hasPeople, justAccepted } from "./around";

const nobody: Around = { groups: [], friends: [], coaches: [], athletes: [] };
const last = (started_at: string) => ({ name: "x", started_at, kind: null, sets_per_muscle: {}, exercise: null });

test("the page is there for who has a group, a coach, someone to coach, someone else on the server or another server", () => {
  expect(hasPeople(nobody, false)).toBe(false);
  expect(hasPeople(nobody, true)).toBe(true);
  // Without a group too: whoever is invited to be coached is told to open it.
  expect(hasPeople({ ...nobody, others: true }, false)).toBe(true);
  expect(hasPeople({ ...nobody, others: false }, false)).toBe(false);
  // Also before anybody shares: the choice to share is made there.
  expect(hasPeople({ ...nobody, groups: [{ id: "g", name: "", friends: false }] }, false)).toBe(true);
  expect(hasPeople({ ...nobody, coaches: [{ id: "c", name: "C", accepted: false }] }, false)).toBe(true);
  expect(hasPeople({ ...nobody, athletes: [{ id: "a", name: "A", accepted: false }] }, false)).toBe(true);
});

test("who trained last comes first, who never did comes last", () => {
  const people = [
    { id: "1", name: "Zoe" },
    { id: "2", name: "Ada", last: null },
    { id: "3", name: "Bea", last: last("2026-12-01T10:00:00Z") },
    { id: "4", name: "Cleo", last: last("2026-12-02T10:00:00Z") },
  ];
  expect(byLast(people).map((p) => p.name)).toEqual(["Cleo", "Bea", "Ada", "Zoe"]);
});

test("who has just accepted an invitation, also when they had accepted before", () => {
  const with_ = (...athletes: Around["athletes"]): Around => ({ ...nobody, athletes });
  const ada = { id: "a", name: "Ada", accepted: true, invited: true, accepted_at: "2026-12-01T10:00:00Z" };
  expect(justAccepted(with_(), with_(ada))?.name).toBe("Ada");
  expect(justAccepted(with_(ada), with_(ada))).toBeNull();
  expect(justAccepted(with_(ada), with_({ ...ada, accepted_at: "2026-12-02T10:00:00Z" }))?.name).toBe("Ada");
  // The answer to the coach of a group is not about an invitation.
  expect(justAccepted(with_({ ...ada, accepted: false, invited: false, accepted_at: null }), with_({ ...ada, invited: false }))).toBeNull();
});
