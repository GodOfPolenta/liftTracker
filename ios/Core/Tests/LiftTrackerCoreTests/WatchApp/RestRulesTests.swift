// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

/// The same cases as `RestStateTest.kt`.
struct RestRulesTests {
    private let press = SnapshotExercise(name: "Press", weighted: true, loadLabel: "kg", repsLabel: "reps", loads: nil,
                                         icon: "bench-press")
    private let plank = SnapshotExercise(name: "Plank", weighted: false, loadLabel: "", repsLabel: "", loads: nil, noReps: true,
                                         timed: true)
    private let set = SnapshotSet(id: "a", ex: 0, label: "1/1", type: "normal", target: nil, load: 20, reps: 10, restS: 90,
                                  done: false)
    private let held = SnapshotSet(id: "a", ex: 0, label: "1/1", type: "normal", target: nil, load: nil, reps: nil, restS: 90,
                                   done: false, goalS: 60)

    /// The set to do half a minute before the rest ends, unless `nowMs` says otherwise.
    private func shown(_ exercise: SnapshotExercise, _ set: SnapshotSet, nowMs: Int64 = 70_000, numbers: String? = nil) -> Bool {
        let workout = SnapshotWorkout(id: "w", name: "Push", restEndMs: nil, loads: [], exercises: [exercise], sets: [set])
        let view = WatchView(workout: workout, current: 0, restEndMs: 100_000, restS: 90, lastDone: nil)
        let state = workoutScreenState(WorkoutState(view: view), nowMs: nowMs, nowElapsedMs: 0)
        return showsRest(state.set!, numbersSetId: numbers)
    }

    @Test func theRestIsShownWhileItRunsUntilTheNumbersAreAskedFor() {
        #expect(shown(press, set))
        #expect(!shown(press, set, nowMs: 100_000))
        #expect(!shown(press, set, numbers: "a"))
        #expect(shown(press, set, numbers: "other"))
    }

    @Test func aMissingValueLeavesTheNumbersToChoose() {
        var missing = set
        missing.load = nil
        #expect(!shown(press, missing))
        // Without a load of its own, only the reps are needed.
        var free = press
        free.weighted = false
        #expect(shown(free, missing))
        missing = set
        missing.reps = nil
        #expect(!shown(press, missing))
    }

    @Test func aTimedSetNeedsItsGoalAndItsLoadAndIsNotRunning() {
        #expect(shown(plank, held))
        var other = held
        other.goalS = nil
        #expect(!shown(plank, other))
        other = held
        other.startedMs = 69_000
        #expect(!shown(plank, other))
        var loaded = plank
        loaded.weighted = true
        #expect(!shown(loaded, held))
        other = held
        other.load = 10
        #expect(shown(loaded, other))
    }

    @Test func nothingToSayOrCardioLeavesTheScreenAsItIs() {
        var nothing = press
        nothing.weighted = false
        nothing.noReps = true
        #expect(!shown(nothing, set))
        let run = SnapshotExercise(name: "Run", weighted: false, loadLabel: "", repsLabel: "", loads: nil, noReps: true, cardio: true)
        #expect(!shown(run, held))
    }

    @Test func theIconGetsSmallerThenGoesWhereRoomIsShort() {
        #expect(restIconSize(room: 90, values: 24, most: 54, least: 28) == 54)
        #expect(restIconSize(room: 60, values: 24, most: 54, least: 28) == 36)
        #expect(restIconSize(room: 50, values: 24, most: 54, least: 28) == nil)
    }
}
