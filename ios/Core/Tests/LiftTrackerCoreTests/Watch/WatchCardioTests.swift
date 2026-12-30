// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

@MainActor
struct WatchCardioTests {
    private let idle = SnapshotSet(id: "a", ex: 0, label: "1/1", type: "normal", target: nil, load: nil, reps: nil,
                                   restS: 60, done: false)

    private func with(_ change: (inout SnapshotSet) -> Void) -> SnapshotSet {
        var set = idle
        change(&set)
        return set
    }

    private var timed: SnapshotSet { with { $0.goalS = 1_800; $0.startedMs = 100_000 } }
    private var far: SnapshotSet { with { $0.goalM = 3_000; $0.recording = true; $0.startedMs = 100_000 } }

    private let ref = SetRef(workoutId: "w", setId: "a")
    private let json = #"{"schema":"lifttracker.watch/1","new":1,"workout":{"id":"w","name":"Run","extra":[1],"#
        + #""exercises":[{"name":"Run","weighted":false,"count":false,"cardio":true,"distance_label":"mi","#
        + #""distance_unit_m":1609.344}],"sets":[{"id":"a","ex":0,"goal_m":3000,"keep":"me"},{"id":"b","ex":0}]}}"#

    @Test func theProgressOfATimeGoalIsInWholeSeconds() {
        #expect(WatchCardio.progress(timed, nowMs: 100_999) == 0)
        #expect(WatchCardio.progress(timed, nowMs: 1_000_000) == 0.5)
        #expect(!WatchCardio.reached(timed, nowMs: 1_899_999))
        #expect(WatchCardio.reached(timed, nowMs: 1_900_000))
        // A recording of an older phone app: the time is not known.
        let old = with { $0.goalS = 60; $0.recording = true }
        #expect(WatchCardio.progress(old, nowMs: 1_000) == nil)
        #expect(WatchCardio.running(old))
        #expect(!WatchCardio.running(idle))
    }

    @Test func theProgressOfADistanceGoalNeedsTheDistance() {
        #expect(WatchCardio.progress(far, nowMs: 200_000) == nil)
        var set = far
        set.distanceM = 1_500
        #expect(WatchCardio.progress(set, nowMs: 200_000) == 0.5)
        set.distanceM = 3_000
        #expect(WatchCardio.reached(set, nowMs: 200_000))
        #expect(WatchCardio.distanceGoalDue(set, signalled: false))
        #expect(!WatchCardio.distanceGoalDue(set, signalled: true))
        // A time goal counts before a distance goal.
        set.goalS = 1_800
        #expect(WatchCardio.progress(set, nowMs: 100_000) == 0)
        #expect(!WatchCardio.distanceGoalDue(set, signalled: false))
    }

    @Test func theNewFieldsAreReadAndTheDistanceIsAddedToItsSetOnly() {
        let workout = WatchSnapshot.parse(json)?.workout
        #expect(workout?.exercises[0].cardio == true)
        #expect(workout?.exercises[0].distanceLabel == "mi")
        #expect(workout?.exercises[0].distanceUnitM == 1_609.344)
        #expect(workout?.sets[0].goalM == 3_000)
        #expect(workout?.sets[0].distanceM == nil)
        let added = WatchCardio.withDistance(json, ref: ref, metres: 1_234)
        #expect(WatchSnapshot.parse(added)?.workout?.sets.map(\.distanceM) == [1_234, nil])
        for part in [#""new":1"#, #""extra":[1]"#, #""keep":"me""#, #""distance_m":1234}"#] {
            #expect(added.contains(part))
        }
        #expect(WatchCardio.withDistance(json, ref: ref, metres: nil) == json)
        #expect(WatchCardio.withDistance(json, ref: SetRef(workoutId: "x", setId: "a"), metres: 5) == json)
        #expect(WatchCardio.withDistance(json, ref: SetRef(workoutId: "w", setId: "x"), metres: 5) == json)
        #expect(WatchCardio.withDistance("no", ref: ref, metres: 5) == "no")
    }

    private func state(_ set: SnapshotSet, restEndMs: Int64? = nil, nowMs: Int64 = 860_000) -> WorkoutScreenState {
        let run = SnapshotExercise(name: "Run", weighted: false, loadLabel: "", repsLabel: "", loads: nil, noReps: true,
                                   cardio: true)
        let workout = SnapshotWorkout(id: "w", name: "Run", restEndMs: restEndMs, loads: [], exercises: [run], sets: [set])
        let view = WatchView(workout: workout, current: 0, restEndMs: restEndMs, restS: 60, lastDone: nil)
        let state = WorkoutState(view: view, connected: true, heart: HeartReading(bpm: 138, atElapsedMs: 0))
        return workoutScreenState(state, nowMs: nowMs, nowElapsedMs: 0)
    }

    @Test func theScreenOfACardioSet() {
        let going = state(timed)
        #expect(going.set?.cardio?.elapsedS == 760)
        #expect(going.set?.cardio?.ring == 760.0 / 1_800)
        #expect(going.largeBpm == 138)
        // Before the start the empty track of a time goal, nothing for a distance.
        #expect(state(with { $0.goalS = 60 }).set?.cardio?.ring == 0)
        #expect(state(with { $0.goalM = 60 }).set?.cardio?.ring == nil)
        // The rest takes the large place, and only while nothing runs.
        #expect(state(idle, restEndMs: 900_000).largeBpm == nil)
        #expect(state(idle, restEndMs: 800_000).largeBpm == 138)
        #expect(state(with { $0.recording = true }, restEndMs: 900_000).set?.rest == nil)
        #expect(state(timed, nowMs: 100_100).set?.cardio?.locked == true)
        #expect(going.set?.cardio?.locked == false)
    }

    @Test func theTimeOfCardioIsRedrawnHoweverLongItRuns() {
        #expect(nextCardioChangeMs(startedMs: 0, nowMs: 7_200_300, perMinute: false) == 700)
        #expect(nextCardioChangeMs(startedMs: 0, nowMs: 7_200_300, perMinute: true) == 59_700)
        #expect(nextCardioChangeMs(startedMs: nil, nowMs: 5, perMinute: false) == nil)
    }

    @Test func theDistanceIsToldEveryTenSecondsWhileASessionRuns() {
        let time = TestScheduler()
        var metres = 0.0
        var told: [Double?] = []
        let feed = DistanceFeed(scheduler: time, recorded: { [ref] in RecordedDistance(ref: ref, metres: metres) },
                                tell: { told.append($0?.metres) })
        feed.update(startedAtMs: nil)
        #expect(told.isEmpty)
        feed.update(startedAtMs: 1)
        metres = 20
        feed.update(startedAtMs: 1)
        time.advance(DistanceFeed.periodMs)
        #expect(told == [0, 20])
        feed.update(startedAtMs: nil)
        time.advance(DistanceFeed.periodMs * 3)
        #expect(told == [0, 20, nil])
    }
}
