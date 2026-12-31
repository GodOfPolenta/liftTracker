// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

/// The same cases as `WatchListTest.kt`, one per rule of the contract.
struct WatchListTests {
    private let bench = SnapshotExercise(name: "Bench", weighted: true, loadLabel: "kg per hand", repsLabel: "reps", loads: nil,
                                         group: "Superset A1")
    private let pullUp = SnapshotExercise(name: "Pull-up", weighted: false, loadLabel: "", repsLabel: "reps", loads: nil,
                                          group: "Superset A2")
    private let raise = SnapshotExercise(name: "Raise", weighted: true, loadLabel: "kg", repsLabel: "reps", loads: nil)

    private func set(_ id: String, _ ex: Int, load: Double? = 22, reps: Int? = 10, done: Bool = false, target: String? = nil,
                     goalS: Int? = nil, goalM: Double? = nil, type: String = "normal") -> SnapshotSet {
        var set = SnapshotSet(id: id, ex: ex, label: id, type: type, target: target, load: load, reps: reps, restS: 90, done: done)
        set.goalS = goalS
        set.goalM = goalM
        return set
    }

    private func view(_ exercises: [SnapshotExercise], _ sets: [SnapshotSet], queue: EventQueue = EventQueue()) -> WatchView {
        let workout = SnapshotWorkout(id: "w", name: "Push", restEndMs: nil, loads: [], exercises: exercises, sets: sets)
        return WatchWorkout.view(snapshot: WatchSnapshot(acks: [:], workout: workout), queue: queue, watch: "4f1c2a9be07d")!
    }

    private func rows(_ exercises: [SnapshotExercise], _ sets: [SnapshotSet]) -> [ListRow] {
        WatchList.rows(view(exercises, sets))
    }

    private func reps(_ values: Int...) -> [RunValue] { values.map(RunValue.reps) }

    private func kg(_ load: Double, _ values: [RunValue], _ label: String? = "reps") -> ListRun {
        ListRun(load: load, unit: "kg", values: values, repsLabel: label)
    }

    private var superset: [SnapshotSet] {
        [
            set("a1", 0, done: true),
            set("b1", 1, load: nil, reps: 8, done: true),
            set("a2", 0),
            set("b2", 1, load: nil, reps: 8),
            set("c1", 2, load: 8, reps: 12, target: "12–15"),
            set("c2", 2, load: 8, reps: 12, target: "12–15"),
        ]
    }

    @Test func inASupersetTheNextExerciseIsTheOtherOneWithItsPlace() {
        var sets = superset
        #expect(WatchList.next(view([bench, pullUp, raise], sets)) == NextExercise(place: "A2", name: "Pull-up"))
        // The last round: after it comes an exercise on its own.
        sets[2].done = true
        #expect(WatchList.next(view([bench, pullUp, raise], sets)) == NextExercise(place: nil, name: "Raise"))
    }

    @Test func nothingIsSaidBeforeTheSameExerciseAtTheLastSetOrWhenAllAreDone() {
        #expect(WatchList.next(view([raise], [set("a", 0), set("b", 0)])) == nil)
        #expect(WatchList.next(view([raise], [set("a", 0)])) == nil)
        #expect(WatchList.next(view([raise], [set("a", 0, done: true)])) == nil)
        #expect(WatchList.next(view([raise], [set("x:right", 0), set("x:left", 0)])) == nil)
    }

    @Test func aSupersetHasOneHeadingAndPlacesAndOneRowIsCurrent() {
        let rows = rows([bench, pullUp, raise], superset)
        #expect(rows.map(\.heading) == ["Superset A", nil, nil])
        #expect(rows.map(\.place) == ["A1", "A2", nil])
        #expect(rows.map(\.state) == [.begun, .begun, .toDo])
        #expect(rows.map(\.current) == [true, false, false])
        #expect(rows.map(\.setsDone) == [1, 1, 0])
        #expect(rows.map(\.setsTotal) == [2, 2, 2])
        #expect(rows[0].runs == [kg(22, reps(10))])
        #expect(rows[1].runs == [ListRun(load: nil, unit: nil, values: reps(8), repsLabel: "reps")])
        // All alike: said once, with the target.
        #expect(rows[2].runs == [kg(8, [.target("12–15")])])
    }

    @Test func warmUpsAreLeftOutUnlessThereIsNothingElse() {
        let rows = rows([raise, raise], [
            set("w", 0, load: 10, done: true, type: "warmup"),
            set("a", 0),
            set("x", 1, load: 10, type: "warmup"),
        ])
        #expect(rows[0].state == .toDo)
        #expect(rows[0].setsTotal == 1)
        #expect(rows[0].current)
        #expect(rows[1].runs == [kg(10, reps(10))])
    }

    @Test func setsWithTheSameLoadNextToEachOtherAreARun() {
        let rows = rows([raise], [
            set("a", 0, load: 60, reps: 8, done: true),
            set("b", 0, load: 60, reps: 8, done: true),
            set("c", 0, load: 65, reps: 6, done: true),
            set("d", 0, load: 60, reps: 5, done: true),
        ])
        #expect(rows[0].state == .done)
        #expect(rows[0].runs == [kg(60, reps(8, 8)), kg(65, reps(6)), kg(60, reps(5))])
    }

    @Test func aSetToDoSaysTheTargetsEachWhenTheyDiffer() {
        let equal = rows([raise], [set("a", 0, target: "8–10"), set("b", 0, target: "8–10")])
        #expect(equal[0].runs == [kg(22, [.target("8–10")])])
        let different = rows([raise], [set("a", 0, target: "10"), set("b", 0, target: "8")])
        #expect(different[0].runs == [kg(22, [.target("10"), .target("8")])])
    }

    @Test func withoutALoadTheRepsWhateverTheLoadOfAnUnweightedOne() {
        let rows = rows([pullUp], [set("a", 0, load: 5, reps: 8), set("b", 0, reps: 6)])
        #expect(rows[0].runs == [ListRun(load: nil, unit: nil, values: reps(8, 6), repsLabel: "reps")])
    }

    @Test func aSingleRepIsSaidInTheSingularOnlyOfAnEnglishLabel() {
        #expect(rows([raise], [set("a", 0, reps: 1, done: true)])[0].runs == [kg(22, reps(1), "rep")])
        var sides = pullUp
        sides.repsLabel = "reps each side"
        #expect(rows([sides], [set("a", 0, target: "1")])[0].runs[0].repsLabel == "rep each side")
        var italian = raise
        italian.repsLabel = "rip."
        #expect(rows([italian], [set("a", 0, reps: 1)])[0].runs[0].repsLabel == "rip.")
        let two = [set("a", 0, reps: 1, done: true), set("b", 0, reps: 1, done: true)]
        #expect(rows([raise], two)[0].runs[0].repsLabel == "reps")
    }

    @Test func unknownValuesAreLeftOut() {
        let some = rows([raise], [set("a", 0, reps: nil, done: true), set("b", 0, done: true)])
        #expect(some[0].runs == [kg(22, reps(10))])
        let load = rows([raise], [set("a", 0, reps: nil), set("b", 0, reps: nil)])
        #expect(load[0].runs == [kg(22, [], nil)])
        #expect(rows([raise], [set("a", 0, load: nil, reps: nil)])[0].runs == [])
    }

    @Test func aSetDoneOnEachSideIsOneSetDoneWhenBothSidesAre() {
        let rows = rows([raise], [
            set("x:right", 0, load: 10, done: true),
            set("x:left", 0, load: 12, done: true),
            set("y:right", 0, done: true),
            set("y:left", 0),
        ])
        #expect(rows[0].state == .begun)
        #expect(rows[0].setsDone == 1)
        #expect(rows[0].setsTotal == 2)
        #expect(rows[0].runs == [kg(10, reps(10))])
    }

    @Test func aTimeOrADistanceSaysTheGoalToDoAndNoValuesOnceBegun() {
        let plank = SnapshotExercise(name: "Plank", weighted: true, loadLabel: "kg", repsLabel: "s", loads: nil, timed: true)
        let run = SnapshotExercise(name: "Run", weighted: false, loadLabel: "", repsLabel: "", loads: nil, noReps: true,
                                   cardio: true, distanceLabel: "km", distanceUnitM: 1_000)
        let toDo = rows([plank, run, run], [
            set("a", 0, load: 10, reps: nil, goalS: 60),
            set("b", 0, load: 10, reps: nil, goalS: 60),
            set("c", 1, load: nil, reps: nil, goalM: 3_000),
            set("d", 2, load: nil, reps: nil, goalS: 1_800, goalM: 3_000),
        ])
        #expect(toDo[0].runs == [kg(10, [.seconds(60)], nil)])
        #expect(toDo[1].runs.map(\.values) == [[.distance(metres: 3_000, label: "km", unitM: 1_000)]])
        #expect(toDo[2].runs.map(\.values) == [[.seconds(1_800)]])
        let begun = rows([plank], [set("a", 0, done: true, goalS: 60), set("b", 0, goalS: 60)])
        #expect(begun[0].state == .begun)
        #expect(begun[0].runs == [])
    }

    @Test func anExerciseWithoutACountSaysNoValuesOnceDone() {
        var carry = raise
        carry.noReps = true
        #expect(rows([carry], [set("a", 0, done: true)])[0].runs == [])
        #expect(rows([carry], [set("a", 0)])[0].runs == [kg(22, [], nil)])
    }

    @Test func allDoneLeavesNoRowCurrentAndAnExerciseWithoutSetsHasNone() {
        let rows = rows([raise, raise], [set("a", 0, done: true)])
        #expect(rows.count == 1)
        #expect(!rows[0].current)
        #expect(rows[0].state == .done)
    }

    @Test func aRowCarriesTheIconOfItsExercise() {
        var pressed = bench
        pressed.icon = "bench-press"
        #expect(rows([pressed, raise], [set("a", 0), set("b", 1)]).map(\.icon) == ["bench-press", nil])
    }

    @Test func theQueueIsAppliedOnTop() {
        let queue = EventQueue().done(workout: "w", set: "a", load: 24, reps: 9, atMs: 0)
        let view = view([raise, pullUp], [set("a", 0), set("b", 0), set("c", 1)], queue: queue)
        #expect(WatchList.rows(view)[0].state == .begun)
        #expect(WatchList.rows(view)[0].runs == [kg(24, reps(9))])
        #expect(WatchList.next(view) == NextExercise(place: "A2", name: "Pull-up"))
    }

    @Test func theLinesOfARowDoNotBreakBetweenANumberAndItsUnit() {
        func text(_ runs: ListRun...) -> String {
            WatchList.text(runs, locale: Locale(identifier: "it_IT")).replacingOccurrences(of: WatchList.joined, with: "_")
        }
        #expect(text(kg(22.5, reps(8, 8)), kg(65, reps(6))) == "22,5_kg_×_8, 8_reps\n65_kg_×_6_reps")
        #expect(text(kg(22, [], nil)) == "22_kg")
        #expect(text(kg(10, [.seconds(65), .seconds(600)], nil)) == "10_kg_×_1:05,_10:00")
        #expect(text(ListRun(load: nil, unit: nil, values: [.target("8–10")], repsLabel: "reps")) == "8–\u{2060}10_reps")
        #expect(text(ListRun(load: nil, unit: nil, values: [.distance(metres: 2_500, label: nil, unitM: nil)],
                             repsLabel: nil)) == "2,5_km")
        #expect(WatchList.apart("3 sets\(WatchList.joined)· 22 kg") == "3 sets\n22 kg")
        #expect(WatchList.apart("1 of 3 done: 22 kg") == "1 of 3 done:\n22 kg")
    }

    @Test func theListClosesForAnotherWorkoutWithTheWristDownAndAtTheEndOfTheRest() {
        var resting = view([raise], [set("a", 0, done: true), set("b", 0)])
        resting.restEndMs = 100
        let open = ListOpening(resting, nowMs: 50)
        #expect(open.at(resting, dimmed: false, nowMs: 99) == open)
        #expect(open.at(resting, dimmed: false, nowMs: 100) == nil)
        #expect(open.at(resting, dimmed: true, nowMs: 60) == nil)
        #expect(open.at(nil, dimmed: false, nowMs: 60) == nil)
        var other = resting
        other.workout.id = "other"
        #expect(open.at(other, dimmed: false, nowMs: 60) == nil)
        // Opened with the rest over it stays, and a rest begun meanwhile closes it at its end.
        let late = ListOpening(resting, nowMs: 100)
        #expect(late.restEndMs == nil)
        resting.restEndMs = 200
        #expect(late.at(resting, dimmed: false, nowMs: 150)?.restEndMs == 200)
        // With every set done no rest is shown.
        var done = view([raise], [set("a", 0, done: true)])
        done.restEndMs = 100
        #expect(ListOpening(done, nowMs: 50).at(done, dimmed: false, nowMs: 100) != nil)
    }
}
