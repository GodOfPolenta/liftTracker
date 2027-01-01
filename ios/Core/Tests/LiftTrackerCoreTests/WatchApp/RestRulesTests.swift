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

    /// The first of `sets` that is not done, half a minute before the rest ends unless `restEndMs` says otherwise.
    private func toDo(_ exercises: [SnapshotExercise], _ sets: [SnapshotSet], restEndMs: Int64? = 100_000) -> SetToDo {
        let workout = SnapshotWorkout(id: "w", name: "Push", restEndMs: nil, loads: [], exercises: exercises, sets: sets)
        let view = WatchView(workout: workout, current: sets.firstIndex { !$0.done }, restEndMs: restEndMs, restS: 90, lastDone: nil)
        return workoutScreenState(WorkoutState(view: view), nowMs: 70_000, nowElapsedMs: 0).set!
    }

    private func at(_ id: String, _ ex: Int, done: Bool) -> SnapshotSet {
        var one = set
        one.id = id
        one.ex = ex
        one.done = done
        return one
    }

    @Test func aNewExerciseIsShownOnceAlsoInASuperset() {
        var row = press
        row.icon = "row"
        let both = [press, row]
        #expect(toDo(both, [at("a", 0, done: false), at("b", 1, done: false)]).picture == "bench-press")
        #expect(toDo(both, [at("a", 0, done: true), at("b", 1, done: false)]).picture == "row")
        #expect(toDo(both, [at("a", 0, done: true), at("b", 1, done: true), at("c", 0, done: false)]).picture == nil)
    }

    @Test func noPictureOnCardioNorWhileATimeRuns() {
        var run = press
        run.cardio = true
        #expect(toDo([run], [set]).picture == nil)
        var drawn = plank
        drawn.icon = "front-plank"
        #expect(toDo([drawn], [held]).picture == "front-plank")
        var running = held
        running.startedMs = 69_000
        #expect(toDo([drawn], [running]).picture == nil)
    }

    @Test func thePictureHasItsTurnOnceAndIsNotMadeUpFor() {
        let due = toDo([press], [set])
        #expect(showsPicture(due, pastSetId: nil))
        #expect(showsPicture(due, pastSetId: "other"))
        #expect(!showsPicture(due, pastSetId: "a"))
        #expect(!picturePast(due, unseen: false))
        #expect(picturePast(due, unseen: true))
        #expect(!picturePast(toDo([press], [set], restEndMs: nil), unseen: false))
        #expect(picturePast(toDo([press], [set], restEndMs: 75_000), unseen: false))
        #expect(picturePast(toDo([press], [set], restEndMs: 60_000), unseen: false))
    }

    @Test func theTimeIsAsLargeAsTheRoomAllows() {
        #expect(restTimeSize(room: 60, heights: [48, 42, 37]) == 0)
        #expect(restTimeSize(room: 42, heights: [48, 42, 37]) == 1)
        #expect(restTimeSize(room: 20, heights: [48, 42, 37]) == 2)
    }
}
