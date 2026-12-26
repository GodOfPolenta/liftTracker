// SPDX-License-Identifier: AGPL-3.0-or-later
// What a server would answer, from the documents kept on the device (docs/local-mode.md, "Where the data are").

import { heldLoads } from "../lib/held";
import { activity, exerciseSessions, periods, records, workoutStats } from "../lib/stats";
import type { State } from "../lib/store";
import { overview } from "../lib/strength";

type Data = Pick<State, "me" | "profile" | "workouts" | "exercises">;

/** The body of the answer, or null for what only a server can do. */
export function answer(data: Data, method: string, path: string, now = Date.now()): unknown {
  if (method !== "GET") return null;
  const url = new URL(path, "http://local.invalid");
  const exercises = new Map([...data.exercises].filter(([, e]) => !e.deleted_at));
  const workouts = [...data.workouts.values()].filter((w) => w.ended_at && !w.deleted_at);
  const zone = url.searchParams.get("time_zone") ?? "UTC";
  const [what = "", which = "", id = ""] = url.pathname.replace("/api/v1/", "").toLowerCase().split("/");
  if (what === "me" && !which) return { ...data.me, profile: data.profile, animation_styles: ["3d"] };
  if (what === "cardio" && !which) return { sessions: [] };
  if (what !== "stats") return null;
  switch (which) {
    case "workouts":
      return workoutStats(workouts, id, exercises);
    case "exercises": {
      const { best, events } = records(workouts);
      return {
        exercise_id: id,
        sessions: exerciseSessions(workouts, id),
        records: best.get(id) ?? {},
        record_history: events.filter((e) => e.exercise_id === id && e.kind !== "reps_at_load"),
      };
    }
    case "periods": {
      const group = url.searchParams.get("group") === "day" ? "day" : "week";
      return { group, periods: periods(workouts, exercises, group, zone) };
    }
    case "progress":
      return overview(workouts, exercises, Number(url.searchParams.get("weeks") ?? 12), zone, now);
    case "activity":
      return activity(workouts, exercises, zone, now);
    case "lifts":
      return heldLoads(workouts, exercises, zone, now);
    default:
      return null;
  }
}
