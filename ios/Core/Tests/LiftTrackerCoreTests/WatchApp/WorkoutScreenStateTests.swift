// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct WorkoutScreenStateTests {
    private let sets = [
        SnapshotSet(id: "a", ex: 0, label: "1/2", type: "normal", target: nil, load: 20, reps: 10, restS: 90, done: true),
        SnapshotSet(id: "b", ex: 0, label: "2/2", type: "normal", target: "8–10", load: 20, reps: 10, restS: 90,
                    done: false),
    ]
    private var workout: SnapshotWorkout {
        SnapshotWorkout(id: "w", name: "Push", restEndMs: nil, loads: [], exercises: [
            SnapshotExercise(name: "Press", weighted: true, loadLabel: "kg", repsLabel: "reps", loads: nil),
        ], sets: sets)
    }
    private var view: WatchView { WatchView(workout: workout, current: 1, restEndMs: 100_000, restS: 90, lastDone: "a") }
    private let confirmation = SetConfirmation(workoutId: "w", setId: "a", atElapsedMs: 1_000)

    private func button(_ confirmation: SetConfirmation, _ now: Int64) -> UndoButton {
        undoButton(confirmation, view: view, nowElapsedMs: now)
    }

    private func screen(_ state: WorkoutState, _ now: Int64 = 0, _ elapsed: Int64 = 0) -> WorkoutScreenState {
        workoutScreenState(state, nowMs: now, nowElapsedMs: elapsed)
    }

    @Test func theButtonIsLockedThenUndoesThenConfirmsAgain() {
        #expect(button(confirmation, 1_000 + tapGuardMs - 1) == .locked)
        #expect(button(confirmation, 1_000 + tapGuardMs) == .ready)
        #expect(button(confirmation, 1_000 + undoWindowMs) == .none)
        #expect(button(SetConfirmation(workoutId: "w", setId: "b", atElapsedMs: 1_000), 2_000) == .none)
        #expect(button(SetConfirmation(workoutId: "old", setId: "a", atElapsedMs: 1_000), 2_000) == .none)
    }

    /// `docs/design.md`: a second tap within 0.7 s does nothing.
    @Test func aSecondTapCannotConfirmTheNextSetForAtLeast700Ms() {
        #expect(button(confirmation, 1_000 + 700) == .locked)
    }

    @Test func aWarmUpSetIsMarked() {
        var warmup = view
        warmup.workout.sets[1].type = "warmup"
        #expect(screen(WorkoutState(view: warmup)).set?.warmup == true)
        #expect(screen(WorkoutState(view: view)).set?.warmup == false)
    }

    @Test func theRestCountsDownInWholeSecondsAndStaysAtZero() {
        let state = WorkoutState(view: view)
        #expect(screen(state, 39_500).set?.rest == RestCountdown(leftS: 61, totalS: 90))
        #expect(screen(state, 200_000).set?.rest == RestCountdown(leftS: 0, totalS: 90))
        #expect(screen(state, 0).set?.rest == RestCountdown(leftS: 100, totalS: 100))
        #expect(RestCountdown(leftS: 61, totalS: 120).fractionAhead == 0.5)
        #expect(RestCountdown(leftS: 0, totalS: 90).fractionAhead == 0)
    }

    @Test func turnedRepsAreKeptForTheirSetUntilThePhoneChangesThem() {
        var state = WorkoutState(view: view, turned: TurnedReps(setId: "b", planned: 10, reps: 11))
        #expect(screen(state).set?.shownReps == 11)
        #expect(screen(state).set?.reps == 10)
        state.turned = TurnedReps(setId: "b", planned: 12, reps: 11)
        #expect(screen(state).set?.shownReps == 10)
        state.turned = TurnedReps(setId: "a", planned: 10, reps: 11)
        #expect(screen(state).set?.shownReps == 10)
    }

    @Test func aTurnedLoadIsKeptForItsSetUntilThePhoneChangesIt() {
        var state = WorkoutState(view: view, turnedLoad: TurnedLoad(setId: "b", planned: 20, load: 25))
        #expect(screen(state).set?.shownLoad == 25)
        #expect(screen(state).set?.load == 20)
        state.turnedLoad = TurnedLoad(setId: "b", planned: 22.5, load: 25)
        #expect(screen(state).set?.shownLoad == 20)
        state.turnedLoad = TurnedLoad(setId: "a", planned: 20, load: 25)
        #expect(screen(state).set?.shownLoad == 20)
    }

    @Test func aSetIsNotConfirmedWithoutRepsUnlessItHasNone() throws {
        func set(_ exercise: SnapshotExercise) throws -> SetToDo {
            var changed = view
            changed.workout.exercises = [exercise]
            return try #require(screen(WorkoutState(view: changed)).set)
        }
        let exercise = workout.exercises[0]
        var without = exercise
        without.noReps = true
        #expect(try set(exercise).missingReps(nil))
        #expect(try !set(exercise).missingReps(8))
        #expect(try !set(exercise).noReps)
        #expect(try set(without).noReps)
        #expect(try !set(without).missingReps(nil))
    }

    @Test func onlyASetBeingRecordedOnAMachineIsAskedAbout() throws {
        #expect(try #require(screen(WorkoutState(view: view)).set).checkTap(8) == .confirm)
        var recorded = view
        recorded.workout.sets = recorded.workout.sets.map {
            var set = $0
            set.recording = true
            return set
        }
        let set = try #require(screen(WorkoutState(view: recorded)).set)
        #expect(set.checkTap(8) == .askStop)
        #expect(set.checkTap(nil) == .pickReps)
    }

    @Test func noSetToDoWhenAllAreDone() {
        var done = view
        done.current = nil
        let state = screen(WorkoutState(view: done))
        #expect(state.set == nil)
        #expect(state.hasWorkout)
    }

    @Test func theHeartRateIsShownOnlyWhileFresh() {
        let state = WorkoutState(view: view, heart: HeartReading(bpm: 128, atElapsedMs: 1_000))
        #expect(screen(state, 0, 1_000 + heartFreshMs - 1).bpm == 128)
        #expect(screen(state, 0, 1_000 + heartFreshMs).bpm == nil)
        var noView = state
        noView.view = nil
        #expect(screen(noView, 0, 1_000).bpm == nil)

        // Measuring without a reading is said only after a while.
        let measuring = WorkoutState(view: view, measuringSinceElapsedMs: 1_000)
        #expect(!screen(measuring, 0, 1_000 + heartFreshMs - 1).heartMissing)
        #expect(screen(measuring, 0, 1_000 + heartFreshMs).heartMissing)
        var gone = measuring
        gone.view = nil
        #expect(!screen(gone, 0, 1_000 + heartFreshMs).heartMissing)
        var notMeasuring = measuring
        notMeasuring.measuringSinceElapsedMs = nil
        #expect(!screen(notMeasuring, 0, 1_000 + heartFreshMs).heartMissing)
        // A reading puts it off.
        var read = measuring
        read.heart = HeartReading(bpm: 128, atElapsedMs: 5_000)
        #expect(!screen(read, 0, 5_000 + heartFreshMs - 1).heartMissing)
        #expect(screen(read, 0, 5_000 + heartFreshMs).heartMissing)
        // A reading of before measuring began does not count.
        read.measuringSinceElapsedMs = 20_000
        #expect(!screen(read, 0, 20_000 + heartFreshMs - 1).heartMissing)
    }

    @Test func theCountdownChangesAtEachWholeSecondAndStopsAtTheEnd() {
        #expect(nextRestChangeMs(restEndMs: 90_000, nowMs: 0) == 1_000)
        #expect(nextRestChangeMs(restEndMs: 90_000, nowMs: 600) == 400)
        #expect(nextRestChangeMs(restEndMs: 90_000, nowMs: 89_999) == 1)
        #expect(nextRestChangeMs(restEndMs: 90_000, nowMs: 90_000) == nil)
        #expect(nextRestChangeMs(restEndMs: nil, nowMs: 0) == nil)
    }
}

/// The screen of a set held for a time.
struct WorkoutTimerStateTests {
    private let first = SnapshotSet(id: "a", ex: 0, label: "1/2", type: "normal", target: nil, load: nil, reps: nil,
                                    restS: 60, done: true)
    private let second = SnapshotSet(id: "b", ex: 0, label: "2/2", type: "normal", target: nil, load: nil, reps: nil,
                                     restS: 60, done: false)

    private func view(_ startedMs: Int64?, goalS: Int? = 45) -> WatchView {
        var running = second
        running.goalS = goalS
        running.startedMs = startedMs
        let plank = SnapshotExercise(name: "Plank", weighted: false, loadLabel: "", repsLabel: "", loads: nil,
                                     noReps: true, timed: true)
        let workout = SnapshotWorkout(id: "w", name: "Core", restEndMs: nil, loads: [], exercises: [plank],
                                      sets: [first, running])
        return WatchView(workout: workout, current: 1, restEndMs: nil, restS: 0, lastDone: "a")
    }

    private func timed(_ startedMs: Int64?, _ nowMs: Int64, goalS: Int? = 45) throws -> SetToDo {
        let state = WorkoutState(view: view(startedMs, goalS: goalS))
        return try #require(workoutScreenState(state, nowMs: nowMs, nowElapsedMs: 0).set)
    }

    private func held(_ lead: Int64, _ held: Int64, _ locked: Bool, _ on: Bool) -> HeldTimer {
        HeldTimer(leadS: lead, heldS: held, locked: locked, keepScreenOn: on)
    }

    @Test func aTimedSetShowsTheGoalThenTheSecondsToTheStartThenTheTimeHeld() throws {
        let idle = try timed(nil, 0)
        #expect(idle.timed)
        #expect(idle.goalS == 45)
        #expect(idle.timer == nil)
        #expect(try timed(nil, 0, goalS: nil).goalS == nil)
        #expect(try timed(105_000, 100_000).timer == held(5, 0, true, true))
        #expect(try timed(105_000, 104_999).timer == held(1, 0, false, true))
        #expect(try timed(105_000, 105_000).timer == held(0, 0, false, true))
        #expect(try timed(105_000, 166_900).timer == held(0, 61, false, true))
        #expect(try timed(105_000, 105_000 + timerAwakeMs).timer?.keepScreenOn == false)
    }

    @Test func aSecondTapRightAfterStartDoesNothing() throws {
        #expect(try timed(105_000, 100_000 + tapGuardMs - 1).timer?.locked == true)
        #expect(try timed(105_000, 100_000 + tapGuardMs).timer?.locked == false)
    }

    @Test func whileATimeRunsTheButtonIsNotUndo() {
        let confirmation = SetConfirmation(workoutId: "w", setId: "a", atElapsedMs: 1_000)
        #expect(undoButton(confirmation, view: view(5_000), nowElapsedMs: 2_000) == .none)
    }

    @Test func aRunningTimeChangesAtEachWholeSecondForTenMinutes() {
        #expect(nextTimerChangeMs(startedMs: 5_000, nowMs: 0) == 1_000)
        #expect(nextTimerChangeMs(startedMs: 5_000, nowMs: 600) == 400)
        #expect(nextTimerChangeMs(startedMs: 5_000, nowMs: 5_000) == 1_000)
        #expect(nextTimerChangeMs(startedMs: 5_000, nowMs: 6_250) == 750)
        #expect(nextTimerChangeMs(startedMs: 5_000, nowMs: 5_000 + timerAwakeMs) == nil)
        #expect(nextTimerChangeMs(startedMs: nil, nowMs: 0) == nil)
    }
}
