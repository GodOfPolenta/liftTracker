// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { nextLoads, withNextLoads } from "./nextload";
import type { Exercise, Gym, Proposal, Routine, RoutineExercise, RoutineSet, Workout, WorkoutSet } from "./types";

const NOW = Date.parse("2026-12-30T10:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const ex = (id: string, more: Partial<Exercise> = {}): Exercise => ({ id, source: "builtin", name_en: id, equipment_kinds: ["barbell"], primary_muscles: [], secondary_muscles: [], tracking_type: "weight_reps", default_load_mode: "total", ...more });
const exercises = new Map(
  [
    ex("bench"),
    ex("curl", { equipment_kinds: ["adjustable_dumbbell"], default_load_mode: "per_hand" }),
    ex("cable", { equipment_kinds: ["cable_stack"] }),
    ex("press", { equipment_kinds: ["machine"] }),
    ex("bell", { equipment_kinds: ["fixed_weight"] }),
    ex("dip", { equipment_kinds: ["other"] }),
    ex("help", { name_en: "Assisted pull-up" }),
    ex("plank", { tracking_type: "duration" as Exercise["tracking_type"] }),
  ].map((e) => [e.id, e]),
);
const item = (kind: string, attributes: Record<string, unknown>, quantity = 1) => ({ id: `${kind}${JSON.stringify(attributes)}`, kind, name: kind, quantity, attributes });
const gym = {
  id: "g",
  equipment: [
    item("barbell", { bar_kg: 20 }),
    ...[20, 10, 5, 2.5, 1.25].map((mass_kg) => item("plate", { mass_kg }, 4)),
    item("adjustable_dumbbell", { min_kg: 5, max_kg: 30, increment_kg: 2.5 }, 2),
    item("cable_stack", { increment_kg: 5, max_kg: 50 }),
  ],
} as unknown as Gym;

const goal = (load_kg: number | null, more: Partial<RoutineSet> = {}): RoutineSet => ({ set_type: "normal", load_kg, load_mode: "total", reps_min: 6, reps_max: 8, ...more });
const three = (load_kg: number, more: Partial<RoutineSet> = {}) => [1, 2, 3].map(() => goal(load_kg, more));
type Did = Partial<WorkoutSet> | number;
const routineOf = (sets: RoutineSet[], id = "bench", more: Partial<RoutineExercise> = {}): Routine => ({ id: "r", name: "R", updated_at: ago(9), content: { exercises: [{ key: "a", exercise_id: id, sets, ...more }] } });
/** A workout from that routine; a number alone is the reps, at the planned load. */
const didOf = (routine: Routine, did: Did[], more: Partial<Workout> = {}): Workout => {
  const plan = routine.content.exercises[0]!;
  const sets = did.map((d, i) => {
    const planned = plan.sets[i] ?? null;
    return { id: `${i}`, position: i, set_type: planned?.set_type ?? "normal", load_kg: planned?.load_kg ?? null, load_mode: planned?.load_mode ?? "total", completed: true, planned, reps: 8, ...(typeof d === "number" ? { reps: d } : d) } as WorkoutSet;
  });
  return { id: "w", routine_id: "r", started_at: ago(1), ended_at: ago(1), exercises: [{ id: "e", planned_key: "a", exercise: { id: plan.exercise_id }, sets }], ...more } as unknown as Workout;
};
const offersOf = (routine: Routine, workouts: Workout[], more: { gym?: Gym | undefined; proposals?: Proposal[] } = {}) => nextLoads(routine, { exercises, workouts, proposals: [], gym, stepKg: 2.5, now: NOW, ...more });
const steps = (routine: Routine, did: Did[], more: Partial<Workout> = {}, on: Gym | undefined = gym) => offersOf(routine, [didOf(routine, did, more)], { gym: on })[0]?.steps.map((s) => [s.from, s.to]);

test("every set at the top of the range: the next load the gym can make", () => {
  expect(steps(routineOf(three(72.5)), [8, 8, 8])).toEqual([[72.5, 75]]);
  expect(steps(routineOf(three(72.5)), [8, 8, 7])).toBeUndefined();
  expect(steps(routineOf(three(72.5)), [8, 8])).toBeUndefined();
  expect(steps(routineOf(three(72.5)), [8, 8, { completed: false }])).toBeUndefined();
  expect(steps(routineOf(three(72.5)), [8, 8, { load_kg: 70 }])).toBeUndefined();
  expect(steps(routineOf(three(40), "cable"), [8, 8, 8])).toEqual([[40, 45]]);
  expect(steps(routineOf(three(50), "cable"), [8, 8, 8])).toBeUndefined();
});

test("no number is invented", () => {
  expect(steps(routineOf(three(40), "press"), [8, 8, 8])).toBeUndefined();
  expect(steps(routineOf(three(175)), [8, 8, 8])).toBeUndefined();
  expect(steps(routineOf([goal(null)]), [8])).toBeUndefined();
});

test("with no gym, or one without equipment, the usual step", () => {
  const next = (plan: Routine, on?: Gym) => offersOf(plan, [didOf(plan, [8, 8, 8])], { gym: on })[0]?.steps.map((s) => s.to);
  expect(next(routineOf(three(40)))).toEqual([42.5]);
  expect(next(routineOf(three(40)), { ...gym, equipment: [] })).toEqual([42.5]);
  expect(next(routineOf(three(40), "press"))).toEqual([42.5]);
  expect(next(routineOf(three(40), "bench", { increase_kg: 5 }))).toEqual([45]);
  expect(next(routineOf(three(40), "bench", { increase_kg: 1 }))).toEqual([41]);
  expect(next(routineOf(three(16), "bell"))).toBeUndefined();
});

test("the exception of an exercise: at least so much, or never", () => {
  expect(steps(routineOf(three(70), "bench", { increase_kg: 5 }), [8, 8, 8])).toEqual([[70, 75]]);
  expect(steps(routineOf(three(70), "bench", { increase_kg: 4 }), [8, 8, 8])).toEqual([[70, 75]]);
  expect(steps(routineOf(three(70), "bench", { increase_kg: 0 }), [8, 8, 8])).toBeUndefined();
  expect(steps(routineOf(three(70), "bench", { increase_kg: null }), [8, 8, 8])).toEqual([[70, 72.5]]);
  // Said by the person, it holds also where the gym does not know.
  expect(steps(routineOf(three(40), "press", { increase_kg: 2.5 }), [8, 8, 8])).toEqual([[40, 42.5]]);
  expect(steps(routineOf(three(40), "cable", { increase_kg: 6 }), [14, 14, 14])).toEqual([[40, 50]]);
});

test("more used than the routine says", () => {
  const plan = routineOf(three(70));
  const at = (load_kg: number, reps: number) => ({ load_kg, reps });
  expect(steps(plan, [at(75, 7), at(75, 6), at(72.5, 7)])).toEqual([[70, 72.5]]);
  expect(steps(plan, [at(75, 8), at(75, 8), at(75, 8)])).toEqual([[70, 77.5]]);
  expect(steps(plan, [at(75, 5), at(75, 6), at(75, 6)])).toBeUndefined();
  expect(offersOf(plan, [didOf(plan, [at(75, 6), at(75, 6), at(75, 6)])])[0]).toMatchObject({ why: "used", used: 75 });
});

test("reps in reserve: fewer than planned wait, and the jump must leave reps in the range", () => {
  expect(steps(routineOf(three(70, { rir: 2 })), [8, 8, { rir: 1 }])).toBeUndefined();
  expect(steps(routineOf(three(70, { rir: 2 })), [8, 8, { rir: 2 }])).toEqual([[70, 72.5]]);
  const curl = (load: number) => routineOf([1, 2].map(() => goal(load, { load_mode: "per_hand", reps_min: 12, reps_max: 15 })), "curl");
  expect(steps(curl(10), [15, 15])).toBeUndefined();
  expect(steps(curl(10), [21, 21])).toEqual([[10, 12.5]]);
  expect(steps(curl(25), [15, 15])).toEqual([[25, 27.5]]);
});

test("a load added to the body is a small part of what is lifted", () => {
  expect(steps(routineOf(three(5), "dip", { increase_kg: 2.5 }), [8, 8, 8])).toEqual([[5, 7.5]]);
});

test("different loads rise together, never below what they were", () => {
  const plan = routineOf([goal(20, { set_type: "warmup" }), goal(80), goal(70), goal(50, { set_type: "drop" })]);
  expect(steps(plan, [8, 8, 8, 8])).toEqual([[80, 82.5], [70, 70]].slice(0, 1));
  const big = routineOf([goal(80), goal(72.5)], "bench", { increase_kg: 5 });
  expect(steps(big, [8, 8])).toEqual([[80, 85], [72.5, 75]]);
});

test("a last set to failure has nothing to reach, and takes the new load", () => {
  const plan = routineOf([goal(70), goal(70), goal(70, { set_type: "failure", reps_min: null, reps_max: null })]);
  const offers = offersOf(plan, [didOf(plan, [8, 8, 3])]);
  expect(withNextLoads(plan.content, offers).exercises[0]!.sets.map((s) => s.load_kg)).toEqual([72.5, 72.5, 72.5]);
});

test("warm-ups and drop sets stay as they are, and a guessed load is no longer one", () => {
  const plan = routineOf([goal(70, { set_type: "warmup" }), goal(70), goal(70, { set_type: "drop" })], "bench", { estimated: true });
  const after = withNextLoads(plan.content, offersOf(plan, [didOf(plan, [8, 8, 8])]));
  expect(after.exercises[0]!.sets.map((s) => s.load_kg)).toEqual([70, 72.5, 70]);
  expect(after.exercises[0]).not.toHaveProperty("estimated");
  // Taken: the same workout has nothing more to say.
  expect(offersOf({ ...plan, content: after }, [didOf(plan, [8, 8, 8])])).toEqual([]);
});

test("when it waits", () => {
  const plan = routineOf(three(70));
  const good = didOf(plan, [8, 8, 8]);
  const pending = { routine_id: "r", status: "pending" } as Proposal;
  expect(offersOf(plan, [good])).toHaveLength(1);
  expect(offersOf(plan, [good], { proposals: [pending] })).toEqual([]);
  expect(offersOf(plan, [{ ...good, feedback: { pain: 2 } }])).toEqual([]);
  expect(offersOf(plan, [{ ...good, feedback: { pain: 0 } }])).toHaveLength(1);
  expect(offersOf(plan, [{ ...good, started_at: ago(29) }])).toEqual([]);
  expect(offersOf(plan, [{ ...good, ended_at: null }])).toEqual([]);
  expect(offersOf({ ...plan, content: { ...plan.content, once: true } }, [good])).toEqual([]);
  // Only the last workout counts, and only for the sets as they were planned that day.
  expect(offersOf(plan, [{ ...good, started_at: ago(3) }, didOf(plan, [6, 6, 6], { id: "later" })])).toEqual([]);
  expect(offersOf(routineOf(three(72.5)), [good])).toEqual([]);
  expect(offersOf(routineOf(three(70, { reps_max: 10 })), [good])).toEqual([]);
  expect(offersOf(plan, [{ ...good, exercises: [{ ...good.exercises[0]!, exercise: { ...good.exercises[0]!.exercise, id: "curl" } }] }])).toEqual([]);
});

test("not for time, nor for a machine that helps", () => {
  expect(steps(routineOf(three(40), "help"), [8, 8, 8])).toBeUndefined();
  expect(steps(routineOf(three(40), "plank"), [8, 8, 8])).toBeUndefined();
});
