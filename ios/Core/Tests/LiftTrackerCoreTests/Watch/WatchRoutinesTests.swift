// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

private func prepared(_ id: String) -> String {
    #"{"about":"about \#(id)","workout":{"id":"\#(id)","name":"\#(id)","loads":[[2,4]],"rest_beep":true,"#
        + #""exercises":[{"name":"Press","weighted":true,"load_label":"kg","reps_label":"reps","loads":0}],"#
        + #""sets":[{"id":"\#(id)-1","ex":0,"label":"1/2","type":"normal","load":20,"reps":10,"rest_s":90,"done":false},"#
        + #"{"id":"\#(id)-2","ex":0,"label":"2/2","type":"normal","load":20,"reps":10,"rest_s":90,"done":false}]}}"#
}

private let someDays = #"{"2026-12-30":[[2,"Today"],[0,"Saturday"],[1,"Friday"]],"2027-01-05":[[1,"Next"],[0,"x"]]}"#

func routinesJson(madeMs: Int64 = 1_000, days: String = someDays) -> String {
    #"{"schema":"lifttracker.watch-routines/1","made_ms":\#(madeMs),"#
        + #""routines":[\#(["a", "b", "c"].map(prepared).joined(separator: ","))],"days":\#(days)}"#
}

private let me = "me"

struct WatchRoutinesTests {
    private let routines = WatchRoutines.parse(routinesJson())!

    private func order(_ date: String, begun: Set<String> = [], of list: WatchRoutines? = nil) -> [String] {
        (list ?? routines).forDay(date, begun: begun).map { "\($0.routine.workout.id) \($0.line ?? "-")" }
    }

    @Test func malformedOrAnotherSchemaIsNil() {
        #expect(routines.madeMs == 1_000)
        #expect(routines.find("b")?.about == "about b")
        #expect(WatchRoutines.parse("nope") == nil)
        #expect(WatchRoutines.parse(routinesJson().replacingOccurrences(of: "routines/1", with: "routines/2")) == nil)
        #expect(WatchRoutines.parse(routinesJson().replacingOccurrences(of: "\"ex\":0", with: "\"ex\":9")) == nil)
        #expect(WatchSnapshot.parse(routinesJson()) == nil)
    }

    @Test func theOrderOfEachDay() {
        #expect(order("2026-12-30") == ["c Today", "a Saturday", "b Friday"])
        #expect(order("2026-12-01") == order("2026-12-30"))
        #expect(order("2027-02-01") == ["b -", "a -", "c -"])
        #expect(order("2027-01-05") == ["b Next", "a x", "c -"])
        #expect(order("2026-12-30", begun: ["c"]) == ["a Saturday", "b Friday", "c -"])
        let odd = WatchRoutines.parse(routinesJson(days: #"{"2026-12-30":[[7,"no"],[-1,"no"],[1,"yes"]]}"#))
        #expect(order("2026-12-30", of: odd) == ["b yes", "a -", "c -"])
        #expect(begunSince(["a": 500, "b": 2_000], madeMs: 1_000) == ["b": 2_000])
    }

    @Test func theDayIsWrittenTheSameInEveryCalendar() {
        let zone = TimeZone(identifier: "Europe/Rome")!
        #expect(localDay(Date(timeIntervalSince1970: 1_798_671_600), timeZone: zone) == "2026-12-31")
        #expect(localDay(Date(timeIntervalSince1970: 1_798_671_599), timeZone: zone) == "2026-12-30")
    }
}

struct OwnWorkoutTests {
    private let routine = WatchRoutines.parse(routinesJson())!.find("a")!

    private func copy(_ routine: PreparedRoutine? = nil, atMs: Int64 = 1_000) -> BegunWorkout {
        var next = -1
        return OwnWorkout.copy(routine ?? self.routine, watch: me, atMs: atMs) {
            next += 1
            return "id\(next)"
        }!
    }

    private func snapshot(_ workout: SnapshotWorkout?, ack: Int64) -> WatchSnapshot {
        WatchSnapshot(acks: [me: ack], workout: workout)
    }

    @Test func aCopyHasNewIdsAndIsReadyToShow() {
        let begun = copy(atMs: 5_000)
        #expect(begun.workout.id == "id0")
        #expect(begun.setIds == ["id1", "id2"])
        #expect(begun.workout.sets.map(\.id) == begun.setIds)
        #expect(begun.workout.startedMs == 5_000)
        #expect(begun.workout.canEnd)
        #expect(begun.workout.begunOn == me)
        #expect(WatchSnapshot.parse(begun.snapshot)?.workout == begun.workout)
        #expect(begun.snapshot.contains("rest_beep"))
        let real = OwnWorkout.copy(routine, watch: me, atMs: 1_797_955_000_000)!
        #expect(real.workout.id.wholeMatch(of: #/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/#) != nil)
    }

    @Test func entriesOfTheSameSetKeepTheirPartAfterTheColon() {
        let json = routinesJson().replacingOccurrences(of: "\"a-1\"", with: "\"s:right\"")
            .replacingOccurrences(of: "\"a-2\"", with: "\"s:left\"")
        #expect(copy(WatchRoutines.parse(json)!.find("a")).setIds == ["id1:right", "id1:left"])
    }

    @Test func theCopyIsShownUntilItsBeginIsAcknowledged() {
        let begun = copy()
        let id = begun.workout.id
        let queue = EventQueue().begin(workout: id, from: "a", sets: begun.setIds, atMs: 1)
            .done(workout: id, set: "id1", load: 22, reps: 8, atMs: 2_000)
        var other = routine.workout
        other.id = "w1"
        let view = WatchShown.view(snapshot: snapshot(other, ack: 0), own: begun.workout, queue: queue, watch: me)
        #expect(view?.workout.id == id)
        #expect(view?.own == true)
        #expect(view?.doneSets == 1)
        #expect(view?.restEndMs == 92_000)
        #expect(WatchShown.ownPending(begun.workout, snapshot: nil, queue: queue, watch: me))
        #expect(!WatchShown.ownPending(begun.workout, snapshot: snapshot(nil, ack: 1), queue: queue, watch: me))
        #expect(WatchShown.view(snapshot: snapshot(other, ack: 1), own: begun.workout, queue: queue, watch: me)?.workout.id == "w1")
        let ended = queue.end(workout: id, atMs: 3)
        #expect(WatchShown.view(snapshot: snapshot(other, ack: 0), own: begun.workout, queue: ended, watch: me) == nil)
        // Killed after the copy was stored and before the begin was: nothing is shown.
        #expect(WatchShown.view(snapshot: nil, own: begun.workout, queue: EventQueue(), watch: me) == nil)
        #expect(WatchShown.view(snapshot: snapshot(other, ack: 0), own: nil, queue: EventQueue().end(workout: "w1", atMs: 1), watch: me) == nil)
    }

    @Test func beginAndEndAreWrittenAsTheContractSaysAndReadBack() {
        let queue = EventQueue().begin(workout: "w", from: "a", sets: ["s1", "s2"], atMs: 5).end(workout: "w", atMs: 9)
        #expect(queue.message(watch: me, routinesMadeMs: 7)
            == #"{"schema":"lifttracker.watch-events/1","watch":"me","routines":7,"events":["#
            + #"{"seq":1,"workout":"w","type":"begin","from":"a","sets":["s1","s2"],"at_ms":5},"#
            + #"{"seq":2,"workout":"w","type":"end","at_ms":9}]}"#)
        #expect(EventQueue.parseEvents(queue.message(watch: me)) == queue.events)
        var ticks = WatchTicks()
        #expect(ticks.read(queue.message(watch: me), nowMs: 5) == [])
    }
}

struct RoutineScreenStateTests {
    private let routines = WatchRoutines.parse(routinesJson())!

    private func state(_ nav: RoutineNav = RoutineNav(), begun: Set<String> = []) -> RoutineScreenState {
        routineScreenState(routines, begun: begun, date: "2026-12-30", nav: nav)!
    }

    @Test func theNextIsProposedAndTheListHasTheOthers() {
        #expect(state().face == RoutineFace(id: "c", name: "c", about: "about c", line: "Today"))
        #expect(state().others.map(\.id) == ["a", "b"])
        #expect(state(begun: ["c"]).face.id == "a")
        #expect(routineScreenState(nil, begun: [], date: "2026-12-30", nav: RoutineNav()) == nil)
    }

    @Test func backGoesStepByStepAndANewListBackToTheList() {
        let picked = RoutineNav().openList().pick("b")
        #expect(state(picked).face.id == "b")
        #expect(!picked.showsList)
        #expect(picked.back()?.showsList == true)
        #expect(picked.back()?.back() == RoutineNav())
        #expect(RoutineNav().back() == nil)
        #expect(picked.within(routines) == picked)
        #expect(RoutineNav(listOpen: true, picked: "gone").within(routines) == RoutineNav(listOpen: true))
    }

    @Test func whichScreenIsUp() {
        var screen = workoutScreenState(WorkoutState(), nowMs: 0, nowElapsedMs: 0)
        #expect(watchScreen(screen, asked: false, routine: nil) == .noRoutines)
        #expect(watchScreen(screen, asked: true, routine: RoutineNav()) == .routine)
        #expect(watchScreen(screen, asked: false, routine: RoutineNav(listOpen: true)) == .list)
        screen.ended = .saved
        #expect(watchScreen(screen, asked: false, routine: RoutineNav()) == .saved)
        screen.hasWorkout = true
        #expect(watchScreen(screen, asked: true, routine: RoutineNav()) == .workout)
        screen.canFinish = true
        #expect(watchScreen(screen, asked: true, routine: RoutineNav()) == .question)
    }
}
