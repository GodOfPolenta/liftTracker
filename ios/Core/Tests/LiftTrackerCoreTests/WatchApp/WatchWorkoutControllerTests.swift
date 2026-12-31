// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

/// Everything the controller asks of the watch app, written down.
@MainActor
private final class FakeWatch: WatchStoring, WatchSending, WatchBuzzing, WatchSessioning, WatchAlerting,
                               WatchMotionSensing, EventLogging {
    let watchId = "4f1c2a9be07d"
    var queue = EventQueue()
    var snapshot: StoredSnapshot?
    var heart = HeartBuffer()
    var usedAtMs: Int64 = 0
    var shownWorkout: String?
    var routines: String?
    var own: String?
    var begunRoutines: [String: Int64] = [:]
    var finishLearned = false
    var listLearned = false
    var goalSignalled: String?
    var appends = true

    var isReachable = true
    var events: [String] = []
    var hearts: [String] = []
    var lives: [String] = []
    /// The stored queue at each send.
    var storedAtSend: [Int] = []
    var signals: [WatchSignal] = []
    var begun: [String] = []
    var ends: [Bool] = []
    var alerts: [WatchAlert: Int64] = [:]
    var hasMotion = true
    var motion: [String] = []
    var measured: [WatchPush] = []
    var samples = 100
    nonisolated(unsafe) var logged: [String] = []

    func loadQueue() -> EventQueue { queue }
    func saveQueue(_ queue: EventQueue) { self.queue = queue }
    func loadSnapshot() -> StoredSnapshot? { snapshot }
    func saveSnapshot(_ snapshot: StoredSnapshot) { self.snapshot = snapshot }
    func loadRoutines() -> String? { routines }
    func saveRoutines(_ json: String) { routines = json }
    func loadOwn() -> String? { own }
    func saveOwn(_ json: String?) { own = json }
    func loadHeart() -> HeartBuffer { heart }
    func appendHeart(_ entry: HeartEntry) -> Bool {
        if appends { heart.append(workout: entry.workout, sample: entry.sample) }
        return appends
    }
    func saveHeart(_ buffer: HeartBuffer) { heart = buffer }

    func send(events: String?, heart: String?) {
        if let events {
            self.events.append(events)
            storedAtSend.append(queue.events.count)
        }
        if let heart { hearts.append(heart) }
    }
    func send(live: String) { lives.append(live) }
    func buzz(_ signal: WatchSignal) { signals.append(signal) }
    func begin(_ workoutId: String) { begun.append(workoutId) }
    func end(save: Bool) { ends.append(save) }
    func schedule(_ alert: WatchAlert, atMs: Int64) { alerts[alert] = atMs }
    func cancel(_ alert: WatchAlert) { alerts[alert] = nil }
    func start() -> Bool {
        motion.append("start")
        return hasMotion
    }
    func stop() { motion.append("stop") }
    func clear() { motion.append("clear") }
    func pushes(reps: Int) -> [WatchPush] {
        motion.append("pushes \(reps)")
        return measured
    }
    func takeSamples() -> Int { samples }
    nonisolated func event(_ type: String, _ fields: [(String, LogValue)]) { logged.append(type) }
}

@MainActor
struct WatchWorkoutControllerTests {
    private let time = TestScheduler()
    private let watch = FakeWatch()

    private func controller() -> WatchWorkoutController {
        WatchWorkoutController(scheduler: time, store: watch, sender: watch, buzzer: watch, session: watch,
                               alerting: watch, motion: watch, log: watch)
    }

    private func snapshot(_ workout: String? = "w", done: Int = 0, restEnd: Int64? = nil, acks: Int64 = 0,
                          heartAck: Int64? = nil, timed: Bool = false, speed: Bool = false) -> String {
        let exercise = timed
            ? #"{"name":"Plank","weighted":false,"count":false,"timed":true}"#
            : #"{"name":"Press","speed":\#(speed)}"#
        let sets = ["a", "b", "c"].enumerated().map { index, id in
            #"{"id":"\#(id)","ex":0,"load":20,"reps":10,"rest_s":90,"goal_s":30,"done":\#(index < done)}"#
        }.joined(separator: ",")
        let body = workout.map {
            #"{"id":"\#($0)","rest_end_ms":\#(restEnd.map(String.init) ?? "null"),"exercises":[\#(exercise)],"sets":[\#(sets)]}"#
        } ?? "null"
        let heart = heartAck.map { #","heart_acks":{"4f1c2a9be07d":\#($0)}"# } ?? ""
        return #"{"schema":"lifttracker.watch/1","acks":{"4f1c2a9be07d":\#(acks)}\#(heart),"workout":\#(body)}"#
    }

    private func running(timed: Bool = false) -> WatchWorkoutController {
        let controller = controller()
        controller.receive(snapshot: snapshot(timed: timed), version: 1)
        controller.sessionStarted()
        return controller
    }

    /// One reading a second for `seconds`.
    private func measure(_ controller: WatchWorkoutController, _ seconds: Int, bpm: Double = 120) {
        for _ in 0..<seconds {
            controller.heartReading(bpm: bpm, atMs: time.nowMs)
            time.advance(1_000)
        }
    }

    @Test func aSnapshotOpensTheWorkoutOnceAndAnOldOneIsIgnored() {
        let controller = controller()
        controller.receive(snapshot: snapshot(), version: 5)
        #expect(controller.screenState().set?.setId == "a")
        #expect(watch.begun == ["w"])
        #expect(watch.signals == [.opened])
        controller.receive(snapshot: snapshot(done: 1), version: 5)
        #expect(controller.screenState().set?.setId == "a")
        controller.receive(snapshot: "not json", version: 6)
        controller.receive(snapshot: snapshot(done: 1), version: 6)
        #expect(controller.screenState().set?.setId == "b")
        #expect(watch.signals == [.opened])
        #expect(watch.snapshot?.version == 6)
    }

    @Test func confirmStoresThenSendsThenGuardsAndUndoes() {
        let controller = running()
        controller.confirm(load: 22, reps: 9)
        #expect(watch.events.count == 1)
        #expect(watch.storedAtSend == [1])
        #expect(watch.signals.last == .confirm)
        #expect(controller.screenState().set?.setId == "b")
        #expect(controller.screenState().undo == .locked)
        controller.confirm(load: 22, reps: 9)
        controller.undo()
        #expect(watch.queue.events.count == 1)
        time.advance(tapGuardMs)
        #expect(controller.screenState().undo == .ready)
        controller.undo()
        #expect(watch.queue.events.map(\.type) == [.done, .undo])
        // The whole queue each time.
        #expect(EventQueue.parseEvents(watch.events.last ?? "")?.count == 2)
        #expect(controller.screenState().set?.setId == "a")
        #expect(controller.screenState().undo == .none)
    }

    @Test func noConfirmationWithoutRepsOrForAnotherSet() {
        let controller = running()
        controller.confirm(load: 20, reps: nil)
        controller.confirm(load: 20, reps: 5, setId: "b")
        #expect(watch.queue.events.isEmpty)
    }

    @Test func theRestSignalsOnceAtItsEnd() {
        let controller = running()
        controller.confirm(load: 20, reps: 10)
        #expect(controller.nextRestChange == 1_000)
        #expect(watch.alerts.isEmpty)
        time.advance(89_999)
        #expect(!watch.signals.contains(.restOver))
        time.advance(1)
        #expect(watch.signals.filter { $0 == .restOver }.count == 1)
        // The phone moves the end a little.
        controller.receive(snapshot: snapshot(done: 1, restEnd: time.nowMs + 1_000, acks: 1), version: 2)
        time.advance(2_000)
        #expect(watch.signals.filter { $0 == .restOver }.count == 1)
    }

    @Test func withoutASessionNotificationsStandIn() {
        let controller = controller()
        controller.receive(snapshot: snapshot(restEnd: time.nowMs + 60_000), version: 1)
        // Still starting.
        #expect(watch.alerts == [.restOver: time.nowMs + 60_000])
        controller.sessionStarted()
        #expect(watch.alerts.isEmpty)
        controller.sessionFailed()
        #expect(watch.alerts == [.restOver: time.nowMs + 60_000])
        #expect(controller.state.measuringSinceElapsedMs == nil)
        controller.confirm(load: 20, reps: 10)
        #expect(watch.alerts == [.restOver: time.nowMs + 90_000])
        controller.receive(snapshot: snapshot(nil, acks: 1), version: 2)
        #expect(watch.alerts.isEmpty)
        #expect(watch.ends.isEmpty)
        #expect(watch.begun == ["w"])
    }

    @Test func aTimedSetStartsSignalsAndStops() {
        let controller = running(timed: true)
        controller.confirm(load: nil, reps: nil)
        #expect(watch.queue.events.isEmpty)
        controller.start()
        #expect(watch.queue.events.map(\.type) == [.start])
        #expect(watch.queue.events[0].atMs == time.nowMs + 5_000)
        controller.cancel()
        #expect(watch.queue.events.count == 1)
        time.advance(5_000)
        #expect(watch.signals.last == .timerStart)
        time.advance(30_000)
        #expect(watch.signals.last == .goalReached)
        time.advance(4_000)
        controller.confirm(load: nil, reps: nil)
        #expect(watch.queue.events.last?.durationS == 34)
        #expect(watch.signals.filter { $0 == .goalReached }.count == 1)
    }

    /// Two entries of the same set (`docs/watch-protocol.md`, "Timed sets").
    @Test func theSidesOfASetComeOneAfterTheOtherWithoutARestInBetween() {
        let controller = controller()
        controller.receive(snapshot: snapshot(timed: true)
            .replacingOccurrences(of: #""id":"a","ex":0,"load":20,"reps":10,"rest_s":90"#, with: #""id":"s:right","ex":0,"rest_s":0"#)
            .replacingOccurrences(of: #""id":"b""#, with: #""id":"s:left""#), version: 1)
        controller.sessionStarted()
        for (side, next) in [("s:right", "s:left"), ("s:left", "c")] {
            #expect(controller.screenState().set?.setId == side)
            #expect(controller.screenState().set?.rest == nil)
            time.advance(undoWindowMs)
            controller.start()
            time.advance(35_000)
            controller.confirm(load: nil, reps: nil)
            #expect(controller.screenState().set?.setId == next)
        }
        #expect(watch.queue.events.map(\.set) == ["s:right", "s:right", "s:left", "s:left"])
        #expect(watch.queue.events.compactMap(\.durationS) == [30, 30])
        #expect(controller.screenState().set?.rest?.leftS == 90)
    }

    @Test func aStopBeforeASecondIsNoSet() {
        let controller = running(timed: true)
        controller.start()
        time.advance(5_500)
        controller.confirm(load: nil, reps: nil)
        #expect(watch.queue.events.map(\.type) == [.start, .undo])
        #expect(controller.screenState().set?.timer == nil)
    }

    @Test func theGoalHasANotificationWithoutASession() {
        let controller = controller()
        controller.receive(snapshot: snapshot(timed: true), version: 1)
        controller.sessionFailed()
        controller.start()
        #expect(watch.alerts == [.goalReached: time.nowMs + 35_000])
        time.advance(1_000)
        controller.cancel()
        #expect(watch.alerts.isEmpty)
    }

    @Test func theQueueIsSentAgainAfterASnapshotAtMostEvery2sAndOnReachability() {
        let controller = running()
        controller.confirm(load: 20, reps: 10)
        #expect(watch.events.count == 1)
        controller.receive(snapshot: snapshot(), version: 2)
        controller.receive(snapshot: snapshot(), version: 3)
        time.advance(1_999)
        #expect(watch.events.count == 1)
        time.advance(1)
        #expect(watch.events.count == 2)
        watch.isReachable = false
        controller.reachabilityChanged()
        #expect(!controller.screenState().connected)
        #expect(watch.events.count == 2)
        watch.isReachable = true
        controller.reachabilityChanged()
        #expect(watch.events.count == 3)
        controller.receive(snapshot: snapshot(done: 1, acks: 1), version: 4)
        time.advance(5_000)
        #expect(watch.events.count == 3)
        #expect(watch.queue.events.isEmpty)
        #expect(watch.queue.nextSeq == 2)
    }

    @Test func heartIsSampledSentOnceAMinuteAndLiveEvery5s() {
        let controller = running()
        measure(controller, 12)
        #expect(controller.screenState().bpm == 120)
        #expect(watch.heart.entries.map(\.sample.bpm) == [120, 120])
        // The first as soon as there is one.
        #expect(watch.hearts.count == 1)
        #expect(watch.lives.count == 2)
        #expect(WatchLive.parse(watch.lives[0])?.bpm == 120)
        measure(controller, 60)
        #expect(watch.hearts.count == 2)
        watch.isReachable = false
        let lives = watch.lives.count
        measure(controller, 10)
        #expect(watch.lives.count == lives)
    }

    @Test func noLiveValueWithoutAFreshReading() {
        let controller = running()
        measure(controller, 5)
        time.advance(20_000)
        let lives = watch.lives.count
        time.advance(20_000)
        #expect(watch.lives.count == lives)
        #expect(controller.screenState().bpm == nil)
        #expect(controller.screenState().heartMissing)
    }

    @Test func readingsOfNoUseAreLeftOut() {
        let controller = running()
        controller.heartReading(bpm: 0, atMs: time.nowMs)
        controller.heartReading(bpm: 400, atMs: time.nowMs)
        controller.heartReading(bpm: 100, atMs: time.nowMs - 60_000)
        #expect(controller.screenState().bpm == nil)
    }

    @Test func theLastSamplesGoWhenTheWorkoutDisappearsAndPartialAcksAreFollowedUp() {
        let controller = running()
        watch.appends = false
        measure(controller, 12)
        let sent = watch.hearts.count
        // The open window is closed and goes with it.
        controller.receive(snapshot: snapshot(nil), version: 2)
        #expect(watch.heart.entries.count == 3)
        #expect(watch.hearts.count == sent + 1)
        #expect(controller.screenState().bpm == nil)
        let first = watch.heart.entries[0].sample.time
        controller.receive(snapshot: snapshot(nil, heartAck: first), version: 3)
        #expect(watch.heart.entries.count == 2)
        time.advance(2_000)
        #expect(watch.hearts.count == sent + 2)
    }

    @Test func aSessionOf5MinutesIsSavedAShorterOneNot() {
        let controller = running()
        time.advance(299_000)
        controller.receive(snapshot: snapshot(nil), version: 2)
        #expect(watch.ends == [false])
        controller.receive(snapshot: snapshot("x"), version: 3)
        controller.sessionStarted()
        time.advance(300_000)
        controller.receive(snapshot: snapshot("y"), version: 4)
        #expect(watch.ends == [false, true])
        #expect(watch.begun == ["w", "x", "y"])
    }

    @Test func aWorkoutOpenFor4HoursIsNoLongerMeasured() {
        let controller = running()
        time.advance(4 * 60 * 60 * 1_000)
        #expect(watch.ends == [true])
        #expect(controller.screenState().hasWorkout)
        #expect(controller.state.measuringSinceElapsedMs == nil)
        controller.becameActive()
        #expect(watch.begun == ["w"])
    }

    @Test func abandonedAfter3HoursWithoutPhoneAndTaps() {
        let controller = running()
        watch.isReachable = false
        controller.reachabilityChanged()
        time.advance(WatchLifetime.abandonedLimitMs - 1_000)
        #expect(controller.screenState().hasWorkout)
        time.advance(31_000)
        #expect(!controller.screenState().hasWorkout)
        #expect(watch.ends == [false])
        #expect(watch.snapshot != nil)
        controller.becameActive()
        #expect(controller.screenState().hasWorkout)
        #expect(watch.begun == ["w", "w"])
    }

    @Test func aRestartShowsWhatWasStoredUnlessAbandoned() {
        let first = running()
        first.confirm(load: 20, reps: 10)
        time.advance(1_000)
        let again = controller()
        #expect(again.screenState().set?.setId == "b")

        watch.usedAtMs = time.nowMs - WatchLifetime.abandonedLimitMs
        watch.begun = []
        let later = controller()
        #expect(!later.screenState().hasWorkout)
        #expect(watch.begun.isEmpty)
        later.receive(snapshot: snapshot(done: 1, acks: 1), version: 2)
        #expect(later.screenState().hasWorkout)
    }

    private func cardio(_ set: String, acks: Int64 = 0) -> String {
        #"{"schema":"lifttracker.watch/1","acks":{"4f1c2a9be07d":\#(acks)},"workout":{"id":"w","exercises":["#
            + #"{"name":"Run","weighted":false,"count":false,"cardio":true}],"sets":[{"id":"a","ex":0,\#(set)},{"id":"b","ex":0}]}}"#
    }

    private func running(cardio set: String) -> WatchWorkoutController {
        let controller = controller()
        controller.receive(snapshot: cardio(set), version: 1)
        controller.sessionStarted()
        watch.signals = []
        return controller
    }

    @Test func aCardioSetStartsAtTheTapAndSignalsOnlyItsGoal() {
        let controller = running(cardio: #""goal_s":2400"#)
        controller.confirm(load: nil, reps: nil)
        #expect(watch.queue.events.isEmpty)
        controller.start()
        #expect(watch.queue.events.last?.atMs == time.nowMs)
        #expect(watch.signals == [.confirm])
        time.advance(2_399_000)
        #expect(watch.signals == [.confirm])
        time.advance(1_000)
        #expect(watch.signals == [.confirm, .goalReached])
        time.advance(5_500)
        controller.confirm(load: nil, reps: nil)
        #expect(watch.queue.events.last?.type == .done)
        #expect(watch.queue.events.last?.durationS == 2_405)
    }

    @Test func aCardioSetStoppedAtOnceIsNoSet() {
        let controller = running(cardio: #""goal_s":60"#)
        controller.start()
        time.advance(900)
        controller.confirm(load: nil, reps: nil)
        #expect(watch.queue.events.map(\.type) == [.start, .undo])
    }

    @Test func aRecordedCardioSetSendsNoDuration() {
        let controller = running(cardio: #""recording":true,"started_ms":\#(time.nowMs - 60_000)"#)
        controller.start()
        #expect(watch.queue.events.isEmpty)
        controller.confirm(load: nil, reps: nil)
        #expect(watch.queue.events.map(\.type) == [.done])
        #expect(watch.queue.events.last?.durationS == nil)
    }

    @Test func aRecordingWithoutItsStartCanBeStopped() {
        let controller = running(cardio: #""recording":true"#)
        #expect(controller.screenState().set?.cardio?.running == true)
        controller.confirm(load: nil, reps: nil)
        #expect(watch.queue.events.map(\.type) == [.done])
    }

    @Test func aDistanceGoalIsSignalledOnceAlsoAfterARestart() {
        let controller = running(cardio: #""recording":true,"goal_m":3000,"distance_m":2990"#)
        #expect(watch.signals.isEmpty)
        let there = cardio(#""recording":true,"goal_m":3000,"distance_m":3010"#)
        controller.receive(snapshot: there, version: 2)
        controller.receive(snapshot: there, version: 3)
        #expect(watch.signals == [.goalReached])
        self.controller().receive(snapshot: there, version: 4)
        #expect(watch.signals.filter { $0 == .goalReached }.count == 1)
    }

    @Test func aDoubleTapOnCancelDoesNotStartAgain() {
        let controller = running(timed: true)
        controller.start()
        time.advance(tapGuardMs)
        controller.cancel()
        time.advance(tapGuardMs - 1)
        controller.start()
        #expect(watch.queue.events.map(\.type) == [.start, .undo])
        time.advance(1)
        controller.start()
        #expect(watch.queue.events.map(\.type) == [.start, .undo, .start])
    }

    @Test func anOldReadingIsSampledButNotShownOrSentAsCurrent() {
        let controller = running()
        time.advance(60_000)
        controller.heartReading(bpm: 100, atMs: time.nowMs - heartFreshMs)
        #expect(controller.screenState().bpm == nil)
        time.advance(5_000)
        #expect(watch.lives.isEmpty)
        #expect(!watch.heart.entries.isEmpty)
        controller.heartReading(bpm: 110, atMs: time.nowMs - heartFreshMs + 1)
        #expect(controller.screenState().bpm == 110)
    }

    @Test func flushNowSendsWhatWaitsForTheGap() {
        let controller = running()
        controller.confirm(load: 20, reps: 10)
        controller.receive(snapshot: snapshot(), version: 2)
        #expect(watch.events.count == 1)
        controller.flushNow()
        #expect(watch.events.count == 2)
        time.advance(5_000)
        #expect(watch.events.count == 2)
    }

    @Test func losingThePhoneIsNoUse() {
        let controller = running()
        time.advance(60_000)
        let used = watch.usedAtMs
        watch.isReachable = false
        controller.reachabilityChanged()
        #expect(watch.usedAtMs == used)
    }

    @Test func theAccelerometerIsOnOnlyForASetToMeasureInASession() {
        let controller = controller()
        controller.receive(snapshot: snapshot(speed: true), version: 1)
        // The session is still starting.
        #expect(watch.motion == ["clear"])
        controller.sessionStarted()
        #expect(watch.motion == ["clear", "start"])
        watch.measured = [WatchPush(startMs: 1, durationS: 1, strokeM: 0.4)]
        controller.confirm(load: 20, reps: 3)
        #expect(watch.queue.events.last?.pushes == watch.measured)
        // Read before moving on to the next set.
        #expect(watch.motion == ["clear", "start", "pushes 3", "clear"])
        // Confirmed on the phone: the samples are not of the next one.
        controller.receive(snapshot: snapshot(done: 2, acks: 1, speed: true), version: 2)
        #expect(watch.motion.last == "clear")
        controller.receive(snapshot: snapshot(done: 3, acks: 1, speed: true), version: 3)
        #expect(watch.motion.last == "stop")
        #expect(watch.motion.filter { $0 == "start" }.count == 1)
    }

    @Test func otherSetsAreNotMeasured() {
        let controller = running()
        watch.measured = [WatchPush(startMs: 1, durationS: 1, strokeM: 0.4)]
        controller.confirm(load: 20, reps: 3)
        #expect(watch.motion.isEmpty)
        #expect(watch.queue.events.last?.pushes == [])
    }

    @Test func withoutSessionOrAccelerometerTheSetIsStillConfirmed() {
        watch.hasMotion = false
        let controller = controller()
        controller.receive(snapshot: snapshot(speed: true), version: 1)
        controller.sessionStarted()
        controller.confirm(load: 20, reps: 3)
        #expect(watch.queue.events.count == 1)
        #expect(!watch.motion.contains("pushes 3"))
        watch.hasMotion = true
        controller.receive(snapshot: snapshot(done: 1, acks: 1, speed: true), version: 2)
        #expect(watch.motion.last == "start")
        controller.sessionFailed()
        #expect(watch.motion.last == "stop")
    }

    @Test func missingSamplesAreWrittenDown() {
        let controller = controller()
        controller.receive(snapshot: snapshot(speed: true), version: 1)
        controller.sessionStarted()
        time.advance(2_000)
        #expect(!watch.logged.contains("gap"))
        watch.samples = 10
        time.advance(2_000)
        #expect(watch.logged.filter { $0 == "gap" }.count == 1)
        controller.sessionFailed()
        time.advance(10_000)
        #expect(watch.logged.filter { $0 == "gap" }.count == 1)
    }

    @Test func turnedValuesAreKept() {
        let controller = running()
        controller.turned(reps: 12)
        controller.turned(load: 22.5)
        #expect(controller.screenState().set?.shownReps == 12)
        #expect(controller.screenState().set?.shownLoad == 22.5)
    }

    // MARK: Started here

    private func begun() -> WatchWorkoutController {
        watch.isReachable = false
        let controller = controller()
        controller.receive(routines: routinesJson())
        controller.begin(from: "a")
        time.advance(tapGuardMs)
        controller.sessionStarted()
        return controller
    }

    private var types: [WatchEventType] { watch.queue.events.map(\.type) }

    @Test func aWholeWorkoutWithoutThePhone() {
        let controller = begun()
        let id = controller.state.view!.workout.id
        #expect(watch.begun == [id])
        #expect(controller.screenState().canFinish)
        // Its samples are of this workout.
        measure(controller, 12)
        #expect(watch.heart.entries.first?.workout == id)
        controller.confirm(load: 22, reps: 9)
        time.advance(6 * 60_000)
        #expect(controller.screenState().trainedMin == 6)
        controller.end(workout: id)
        #expect(types == [.begin, .done, .end])
        #expect(watch.ends == [true])
        #expect(controller.screenState().ended == .saved)
        #expect(!controller.screenState().hasWorkout)
        // The phone takes them all.
        controller.receive(snapshot: snapshot(nil, acks: 3), version: 1)
        #expect(controller.screenState().ended == .none)
        #expect(watch.own == nil)
        #expect(watch.queue.events.isEmpty)
        #expect(!watch.signals.contains(.opened))
    }

    @Test func aWorkoutStartedHereComesBackAfterTheAppWasClosed() {
        let first = begun()
        first.confirm(load: 22, reps: 9)
        let id = first.state.view?.workout.id
        let again = controller()
        #expect(again.state.view?.workout.id == id)
        #expect(again.state.view?.doneSets == 1)
        // Also with another one open on the phone, until the phone has the begin.
        again.receive(snapshot: snapshot("w"), version: 1)
        #expect(again.state.view?.workout.id == id)
    }

    @Test func aDoubleTapOnStartDoesNotTickTheFirstSet() {
        let controller = controller()
        controller.receive(routines: routinesJson())
        controller.begin(from: "a")
        controller.confirm(load: 20, reps: 10)
        controller.begin(from: "b")
        #expect(types == [.begin])
    }

    @Test func thrownAwayItsRoutineKeepsItsPlace() {
        let controller = begun()
        #expect(controller.state.begun == ["a"])
        time.advance(10 * 60_000)
        controller.end(workout: controller.state.view!.workout.id)
        #expect(controller.state.begun == [])
        #expect(controller.screenState().ended == .none)
        #expect(watch.ends == [false])
        #expect(types == [.begin, .end])
    }

    @Test func thePhoneIsWaitedForAMomentAtTheEnd() {
        let controller = begun()
        watch.isReachable = true
        controller.confirm(load: 22, reps: 9)
        controller.end(workout: controller.state.view!.workout.id)
        #expect(controller.screenState().ended == .waiting)
        time.advance(2_000)
        #expect(controller.screenState().ended == .saved)
        controller.leftFront()
        #expect(controller.screenState().ended == .none)
    }

    @Test func onlyAWorkoutThePageCanEndIsFinishedHere() {
        let controller = running()
        controller.end(workout: "w")
        #expect(types == [])
        // How to finish is of no use then: the other hint is shown.
        controller.showHint()
        #expect(controller.screenState().hint == .list)
    }

    @Test func aNewListIsAnsweredOnceWithWhatTheWatchHolds() {
        let controller = controller()
        controller.receive(routines: routinesJson(madeMs: 7))
        controller.receive(routines: routinesJson(madeMs: 7))
        #expect(watch.events.count == 1)
        #expect(watch.events[0].contains(#""routines":7,"events":[]"#))
        controller.receive(routines: routinesJson(madeMs: 6))
        #expect(watch.routines == routinesJson(madeMs: 7))
        controller.receive(routines: routinesJson(madeMs: 8))
        #expect(watch.routines == routinesJson(madeMs: 8))
    }

    @Test func theHintIsShownOncePerWorkoutUntilTheQuestionWasOpened() {
        let controller = begun()
        controller.showHint()
        #expect(controller.screenState().hint == .finish)
        time.advance(hintMs)
        #expect(controller.screenState().hint == .none)
        controller.showHint()
        #expect(controller.screenState().hint == .none)
        controller.end(workout: controller.state.view!.workout.id)
        controller.begin(from: "b")
        controller.showHint()
        #expect(controller.screenState().hint == .finish)
        controller.finishAsked()
        #expect(controller.screenState().hint == .none)
        #expect(watch.finishLearned)
        // The other one waits for the next workout.
        controller.showHint()
        #expect(controller.screenState().hint == .none)
        controller.end(workout: controller.state.view!.workout.id)
        controller.begin(from: "a")
        controller.showHint()
        #expect(controller.screenState().hint == .list)
        controller.finishAsked()
        #expect(controller.screenState().hint == .list)
        controller.listOpened()
        #expect(controller.screenState().hint == .none)
        #expect(watch.listLearned)
    }
}

@MainActor
struct WatchFileStoreTests {
    @Test func everythingOutlivesTheStore() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UuidV7.generate())
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = WatchFileStore(folder: folder)
        #expect(store.watchId.count == 12)
        #expect(store.loadQueue() == EventQueue())
        #expect(store.loadSnapshot() == nil)
        #expect(store.loadHeart() == HeartBuffer())
        let queue = EventQueue(nextSeq: 7).done(workout: "w", set: "a", load: 2.5, reps: 3, atMs: 4)
        store.saveQueue(queue)
        store.saveSnapshot(StoredSnapshot(json: "{\n}", version: 9))
        let entry = HeartEntry(workout: "w", sample: HeartSample(time: 5, bpm: 100))
        #expect(store.appendHeart(entry))
        store.usedAtMs = 11
        store.shownWorkout = "w"
        store.saveRoutines("{\n\"r\":1}")
        store.saveOwn("{}")
        store.begunRoutines = ["a": 5, "b": 6]
        store.finishLearned = true
        store.listLearned = true

        let again = WatchFileStore(folder: folder)
        #expect(again.watchId == store.watchId)
        #expect(again.loadQueue() == queue)
        #expect(again.loadSnapshot() == StoredSnapshot(json: "{\n}", version: 9))
        #expect(again.loadHeart().entries == [entry])
        #expect(again.usedAtMs == 11)
        #expect(again.shownWorkout == "w")
        #expect(again.loadRoutines() == "{\n\"r\":1}")
        #expect(again.loadOwn() == "{}")
        #expect(again.begunRoutines == ["a": 5, "b": 6])
        #expect(again.finishLearned)
        #expect(again.listLearned)
        again.saveOwn(nil)
        again.begunRoutines = [:]
        #expect(WatchFileStore(folder: folder).loadOwn() == nil)
        #expect(WatchFileStore(folder: folder).begunRoutines == [:])
    }
}
