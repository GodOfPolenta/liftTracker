// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct WatchWorkoutTests {
    private let me = "4f1c2a9be07d"

    private func set(_ id: String, ex: Int = 0, type: String = "normal", load: Double? = 20, reps: Int? = 10,
                     restS: Int = 120, done: Bool = false) -> SnapshotSet {
        SnapshotSet(id: id, ex: ex, label: id, type: type, target: nil, load: load, reps: reps, restS: restS,
                    done: done)
    }

    private func snapshot(_ sets: [SnapshotSet], acks: [String: Int64] = [:]) -> WatchSnapshot {
        let exercise = SnapshotExercise(name: "Press", weighted: true, loadLabel: "kg", repsLabel: "reps", loads: nil)
        return WatchSnapshot(acks: acks, workout: SnapshotWorkout(
            id: "w", name: "Push", restEndMs: nil, loads: [], exercises: [exercise, exercise], sets: sets))
    }

    private func view(_ snapshot: WatchSnapshot, _ queue: EventQueue) throws -> WatchView {
        try #require(WatchWorkout.view(snapshot: snapshot, queue: queue, watch: me))
    }

    private func done(_ queue: EventQueue, _ set: String, _ load: Double?, _ reps: Int?, _ at: Int64) -> EventQueue {
        queue.done(workout: "w", set: set, load: load, reps: reps, atMs: at)
    }

    @Test func offlineEventsApplyOverAnOlderSnapshot() throws {
        let queue = done(done(EventQueue(), "a", 20, 10, 1_000), "b", 20, 8, 200_000)
        let view = try view(snapshot([set("a"), set("b"), set("c")]), queue)
        #expect(view.workout.sets.map(\.done) == [true, true, false])
        #expect(view.current == 2)
        #expect(view.restEndMs == 320_000)
        #expect(view.lastDone == "b")
    }

    @Test func doneUndoAndDoneAgain() throws {
        let start = snapshot([set("a"), set("b")])
        let undone = done(EventQueue(), "a", 22, 9, 1_000).undo(workout: "w", set: "a", atMs: 2_000)
        #expect(try view(start, undone).restEndMs == nil)
        #expect(try view(start, undone).current == 0)
        #expect(try view(start, undone).workout.sets[0].load == 22)
        let again = try view(start, done(undone, "a", 24, 8, 3_000))
        #expect(again.workout.sets[0].load == 24)
        #expect(again.restEndMs == 123_000)
        #expect(again.workout.sets[0].done)
    }

    @Test func theFirstConfirmationWins() throws {
        let view = try view(snapshot([set("a", done: true), set("b")]), done(EventQueue(), "a", 50, 1, 1_000))
        #expect(view.workout.sets[0].load == 20)
        #expect(view.restEndMs == nil)
    }

    @Test func aChangedLoadIsCarriedToLaterSetsThatHadTheSameRepsStayOnTheirSet() throws {
        let start = snapshot([
            set("warm", type: "warmup"),
            set("a"),
            set("other", ex: 1),
            set("b", reps: 6),
            set("c", load: 30),
            set("d"),
        ])
        let sets = try view(start, done(EventQueue(), "a", 22, 9, 0)).workout.sets
        #expect(sets.map(\.load) == [20, 22, 20, 22, 30, 22])
        #expect(sets.map(\.reps) == [10, 9, 10, 6, 10, 10])

        // The first reps fill later sets that have none.
        let empty = snapshot([set("a", reps: nil), set("b", reps: nil), set("c", reps: 6)])
        let filled = try view(empty, done(EventQueue(), "a", 20, 9, 0)).workout.sets
        #expect(filled.map(\.reps) == [9, 9, 6])
    }

    @Test func aSupersetWithoutRestEndsTheRunningOne() throws {
        let start = snapshot([set("a", restS: 90), set("b", ex: 1, restS: 0)])
        let queue = done(EventQueue(), "a", 20, 10, 0)
        #expect(try view(start, queue).restEndMs == 90_000)
        #expect(try view(start, done(queue, "b", 20, 10, 1_000)).restEndMs == nil)
    }

    @Test func anAcknowledgementDropsPartOfTheQueue() throws {
        let queue = done(done(EventQueue(), "a", 20, 10, 0), "b", 20, 10, 1)
        let start = snapshot([set("a"), set("b")], acks: [me: 1])
        // Acknowledged events are not applied even before they are dropped.
        #expect(try !view(start, queue).workout.sets[0].done)
        let left = queue.acknowledge(start.acks[me])
        #expect(left.events.map(\.seq) == [2])
        #expect(left.nextSeq == 3)
        #expect(queue.acknowledge(nil) == queue)
        #expect(EventQueue().acknowledge(9).nextSeq == 10)
    }

    @Test func eventsOfAnotherWorkoutAreNotShown() throws {
        let view = try view(snapshot([set("a")]), EventQueue().done(workout: "old", set: "a", load: 20, reps: 10, atMs: 0))
        #expect(!view.workout.sets[0].done)
        #expect(WatchWorkout.view(snapshot: WatchSnapshot(acks: [:], workout: nil), queue: EventQueue(), watch: me) == nil)
    }
}

/// `reps_follow`: the confirmed reps of a range carry to the later sets.
struct WatchRepsFollowTests {
    private let plain = SnapshotSet(id: "a", ex: 0, label: "1", type: "normal", target: nil, load: 20, reps: 10,
                                    restS: 120, done: false)

    private func with(_ change: (inout SnapshotSet) -> Void) -> SnapshotSet {
        var set = plain
        change(&set)
        return set
    }

    private var range: SnapshotSet { with { $0.repsFollow = true } }

    private func view(_ sets: [SnapshotSet], _ queue: EventQueue) throws -> [SnapshotSet] {
        let exercise = SnapshotExercise(name: "Press", weighted: true, loadLabel: "kg", repsLabel: "reps", loads: nil)
        let workout = SnapshotWorkout(id: "w", name: "Push", restEndMs: nil, loads: [],
                                      exercises: [exercise, exercise], sets: sets)
        return try #require(WatchWorkout.view(snapshot: WatchSnapshot(acks: [:], workout: workout), queue: queue,
                                              watch: "me")).workout.sets
    }

    @Test func laterSetsThatHadTheSameLoadAndRepsFollow() throws {
        let start = [
            with { $0.id = "warm"; $0.type = "warmup" },
            range,
            with { $0.id = "other"; $0.ex = 1 },
            with { $0.id = "b" },
            with { $0.id = "reps"; $0.reps = 6 },
            with { $0.id = "load"; $0.load = 30 },
            with { $0.id = "done"; $0.done = true },
            with { $0.id = "c" },
        ]
        let sets = try view(start, EventQueue().done(workout: "w", set: "a", load: 22, reps: 8, atMs: 0))
        #expect(sets.map(\.reps) == [10, 8, 10, 8, 6, 10, 10, 8])
        #expect(sets.map(\.load) == [20, 22, 20, 22, 22, 30, 20, 22])
    }

    @Test func withoutTheFlagOnTheConfirmedSetTheRepsDoNotFollow() throws {
        var later = range
        later.id = "b"
        let sets = try view([plain, later], EventQueue().done(workout: "w", set: "a", load: 20, reps: 8, atMs: 0))
        #expect(sets.map(\.reps) == [8, 10])
    }

    @Test func undoOnlyUnticksTheSet() throws {
        var later = range
        later.id = "b"
        let start = [range, later]
        let queue = EventQueue().done(workout: "w", set: "a", load: 20, reps: 8, atMs: 0)
        let done = try view(start, queue)
        var unticked = done[0]
        unticked.done = false
        #expect(try view(start, queue.undo(workout: "w", set: "a", atMs: 1_000)) == [unticked, done[1]])
    }
}

/// "Timed sets" of `docs/watch-protocol.md`.
struct WatchTimedSetsTests {
    private let me = "me"
    private let plank = SnapshotExercise(name: "Plank", weighted: false, loadLabel: "", repsLabel: "", loads: nil,
                                         noReps: true, timed: true)

    private func set(_ id: String, done: Bool = false, startedMs: Int64? = nil) -> SnapshotSet {
        SnapshotSet(id: id, ex: 0, label: id, type: "normal", target: nil, load: nil, reps: nil, restS: 60,
                    done: done, goalS: 45, startedMs: startedMs)
    }

    private func view(_ queue: EventQueue, _ sets: SnapshotSet..., restEndMs: Int64? = nil) throws -> WatchView {
        let workout = SnapshotWorkout(id: "w", name: "Core", restEndMs: restEndMs, loads: [], exercises: [plank],
                                      sets: sets)
        return try #require(WatchWorkout.view(snapshot: WatchSnapshot(acks: [:], workout: workout), queue: queue,
                                              watch: me))
    }

    private func start(_ queue: EventQueue, _ set: String, _ at: Int64) -> EventQueue {
        queue.start(workout: "w", set: set, atMs: at)
    }

    @Test func theNewFieldsAreReadAndHaveDefaults() throws {
        let snapshot = WatchSnapshot.parse("""
        {"schema":"lifttracker.watch/1","workout":{"id":"w",
        "exercises":[{"name":"Plank","count":false,"timed":true},{"name":"Press"}],
        "sets":[{"id":"a","ex":0,"goal_s":45,"started_ms":1797955200000},
        {"id":"b","ex":0,"goal_s":null,"started_ms":null},{"id":"c","ex":1}]}}
        """)
        let workout = try #require(snapshot?.workout)
        #expect(workout.exercises.map(\.timed) == [true, false])
        #expect(workout.sets.map(\.goalS) == [45, nil, nil])
        #expect(workout.sets.map(\.startedMs) == [1_797_955_200_000, nil, nil])
    }

    @Test func startAndDurationAreWrittenAndReadBack() {
        let queue = start(EventQueue(), "a", 6_000)
            .done(workout: "w", set: "a", load: nil, reps: nil, atMs: 40_000, durationS: 34)
        let message = queue.message(watch: me)
        #expect(message.contains(#"{"seq":1,"workout":"w","set":"a","type":"start","at_ms":6000}"#))
        #expect(message.contains(#""reps":null,"duration_s":34,"at_ms":40000"#))
        #expect(EventQueue.parseEvents(message) == queue.events)
        let plain = EventQueue().done(workout: "w", set: "a", load: nil, reps: nil, atMs: 1).message(watch: me)
        #expect(!plain.contains("duration_s"))
    }

    @Test func aStartRunsTheSetAndEndsTheRestTheFirstOneWins() throws {
        let queue = start(start(EventQueue(), "b", 6_000), "b", 9_000)
        let view = try view(queue, set("a", done: true), set("b"), restEndMs: 50_000)
        #expect(view.workout.sets[1].startedMs == 6_000)
        #expect(view.restEndMs == nil)
        #expect(WatchWorkout.running(view)?.id == "b")

        let phone = try self.view(queue, set("a", startedMs: 2_000), set("b"))
        #expect(phone.workout.sets.map(\.startedMs) == [2_000, nil])
    }

    @Test func onlyTheSetToDoCanBeRunning() throws {
        let view = try view(start(EventQueue(), "b", 6_000), set("a"), set("b"), restEndMs: 50_000)
        #expect(view.workout.sets[1].startedMs == nil)
        #expect(view.restEndMs == 50_000)
        #expect(WatchWorkout.running(view) == nil)

        let stale = try self.view(EventQueue(), set("a"), set("b", startedMs: 6_000))
        #expect(stale.workout.sets[1].startedMs == nil)

        let done = try self.view(start(EventQueue(), "a", 6_000), set("a", done: true))
        #expect(done.workout.sets[0].startedMs == nil)
    }

    @Test func aDoneStopsTheTimeAndStartsTheRest() throws {
        let queue = start(EventQueue(), "a", 6_000)
            .done(workout: "w", set: "a", load: nil, reps: nil, atMs: 40_000, durationS: 34)
        let view = try view(queue, set("a"), set("b"))
        #expect(view.workout.sets.map(\.done) == [true, false])
        #expect(view.workout.sets[0].startedMs == nil)
        #expect(view.restEndMs == 100_000)
    }

    @Test func anUndoCancelsARunningTimeAndLeavesTheSetToDo() throws {
        let queue = start(EventQueue(), "b", 6_000).undo(workout: "w", set: "b", atMs: 3_000)
        let view = try view(queue, set("a", done: true), set("b"))
        #expect(view.workout.sets[1].startedMs == nil)
        #expect(view.current == 1)
        #expect(view.workout.sets[0].done)

        // And one of a done set takes the time of the snapshot away too.
        let undone = try self.view(EventQueue().undo(workout: "w", set: "a", atMs: 1),
                                   set("a", done: true, startedMs: 5_000))
        #expect(undone.workout.sets[0].startedMs == nil)
    }

    @Test func theSecondsHeldAreRoundedAndBelowOneCancel() {
        #expect(WatchWorkout.heldSeconds(startedMs: 10_000, nowMs: 5_000) == nil)
        #expect(WatchWorkout.heldSeconds(startedMs: 10_000, nowMs: 9_000) == nil)
        #expect(WatchWorkout.heldSeconds(startedMs: 10_000, nowMs: 10_999) == nil)
        #expect(WatchWorkout.heldSeconds(startedMs: 10_000, nowMs: 11_000) == 1)
        #expect(WatchWorkout.heldSeconds(startedMs: 10_000, nowMs: 40_999) == 30)
        #expect(WatchWorkout.heldSeconds(startedMs: 10_000, nowMs: 41_000) == 31)
    }

    @Test func theNextSignalIsTheStartThenTheGoal() {
        #expect(WatchWorkout.nextSignalMs(startedMs: 10_000, goalS: 30, nowMs: 5_000) == 10_000)
        #expect(WatchWorkout.nextSignalMs(startedMs: 10_000, goalS: 30, nowMs: 10_000) == 40_000)
        #expect(WatchWorkout.nextSignalMs(startedMs: 10_000, goalS: 30, nowMs: 40_000) == nil)
        #expect(WatchWorkout.nextSignalMs(startedMs: 10_000, goalS: nil, nowMs: 10_000) == nil)
        #expect(WatchWorkout.nextSignalMs(startedMs: nil, goalS: 30, nowMs: 0) == nil)
        #expect(WatchWorkout.signalTimes(startedMs: 10_000, goalS: 3) == [10_000, 13_000])
        #expect(WatchWorkout.timerLeadMs == 5_000)
    }
}

struct WatchOptionsTests {
    @Test func loadOptions() {
        #expect(WatchWorkout.loadOptions(list: [2, 4], current: 3) == [2, 3, 4])
        #expect(WatchWorkout.loadOptions(list: [2, 4], current: nil) == [nil, 2, 4])
        let fallback = WatchWorkout.loadOptions(list: nil, current: 20)
        #expect(Array(fallback.prefix(3)) == [0, 2.5, 5])
        #expect(fallback.last == 100)
        #expect(WatchWorkout.loadOptions(list: [], current: 80).last == 160)
        #expect(WatchWorkout.loadOptions(list: nil, current: nil).first == .some(nil))
    }

    @Test func repsOptions() {
        #expect(WatchWorkout.repsOptions(current: 10) == (0...100).map { $0 })
        #expect(Array(WatchWorkout.repsOptions(current: nil).prefix(2)) == [nil, 0])
        #expect(WatchWorkout.repsOptions(current: 120).last == 120)
    }
}
