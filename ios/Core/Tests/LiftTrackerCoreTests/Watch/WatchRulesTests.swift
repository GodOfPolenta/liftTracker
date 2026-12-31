// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct WatchTicksTests {
    private let now: Int64 = 1_797_955_100_000

    private typealias Add = (EventQueue) -> EventQueue

    private func message(_ events: Add...) -> String {
        events.reduce(EventQueue()) { $1($0) }.message(watch: "watch")
    }

    private func done(_ agoMs: Int64) -> Add {
        { $0.done(workout: "w", set: "s", load: 20, reps: 10, atMs: now - agoMs) }
    }

    private var undo: Add { { $0.undo(workout: "w", set: "s", atMs: now) } }

    private func tick(_ done: Bool, _ agoMs: Int64) -> WatchTick {
        WatchTick(workout: "w", set: "s", done: done, agoMs: agoMs)
    }

    @Test func eventsAreReadInOrderAndOnlyOnce() {
        var ticks = WatchTicks()
        let both = message(done(2_000), undo)
        #expect(ticks.read(both, nowMs: now) == [tick(true, 2_000), tick(false, 0)])
        #expect(ticks.read(both, nowMs: now + 1_000) == [])
        #expect(ticks.read(message(done(2_000)), nowMs: now) == [])
    }

    @Test func aDoneCountsOnlyWhenRecentWithSomeSkewOfTheClocks() {
        var ticks = WatchTicks()
        #expect(ticks.read(message(done(30_000)), nowMs: now).count == 1)
        #expect(ticks.read(message(done(30_001)), nowMs: now).count == 0)
        #expect(ticks.read(message(done(-30_000)), nowMs: now) == [tick(true, 0)])
        #expect(ticks.read(message(done(-30_001)), nowMs: now).count == 0)
    }

    @Test func aStartTicksNothingAndTheRestOfItsMessageIsRead() {
        var ticks = WatchTicks()
        let start: Add = { $0.start(workout: "w", set: "s", atMs: now + 5_000) }
        let timed: Add = { $0.done(workout: "w", set: "s", load: nil, reps: nil, atMs: now - 1_000, durationS: 30) }
        #expect(ticks.read(message(start, timed, undo), nowMs: now) == [tick(true, 1_000), tick(false, 0)])
        // The same done written without its duration is the same one.
        #expect(ticks.read(message(start, done(1_000)), nowMs: now) == [])
    }

    @Test func aMalformedMessageGivesNothingAndIsReadWholeOrNotAtAll() {
        var ticks = WatchTicks()
        let good = message(done(1_000))
        let broken = good.replacingOccurrences(of: "]}", with: #",{"seq":2}]}"#)
        #expect(ticks.read(broken, nowMs: now) == [])
        #expect(ticks.read("not json", nowMs: now) == [])
        #expect(ticks.read("[1]", nowMs: now) == [])
        #expect(ticks.read(good, nowMs: now).count == 1)
    }
}

struct WatchLifetimeTests {
    private let old = WatchLifetime.abandonedLimitMs

    @Test func abandonedWithoutPhoneAndTapsFor3Hours() {
        #expect(!WatchLifetime.isAbandoned(now: old, hasWorkout: true, reachable: true, lastUsed: 0))
        #expect(!WatchLifetime.isAbandoned(now: old - 1, hasWorkout: true, reachable: false, lastUsed: 0))
        #expect(WatchLifetime.isAbandoned(now: old, hasWorkout: true, reachable: false, lastUsed: 0))
        #expect(!WatchLifetime.isAbandoned(now: old, hasWorkout: false, reachable: false, lastUsed: 0))
    }

    @Test func aStartWithAStoredWorkout() {
        #expect(!WatchLifetime.startsAbandoned(hasWorkout: false, usedAtMs: 0, nowMs: old))
        #expect(!WatchLifetime.startsAbandoned(hasWorkout: true, usedAtMs: 1, nowMs: old))
        #expect(WatchLifetime.startsAbandoned(hasWorkout: true, usedAtMs: 0, nowMs: old))
    }
}

struct WatchOpeningTests {
    private func opens(_ enabled: Bool, _ workout: String?, _ lastShown: String?, _ screenOpen: Bool) -> Bool {
        WatchOpening.shouldOpen(enabled: enabled, workout: workout, lastShown: lastShown, screenOpen: screenOpen)
    }

    @Test func opensOnceForANewWorkout() {
        #expect(opens(true, "b", "a", false))
        #expect(opens(true, "a", nil, false))
        #expect(!opens(true, "a", "a", false))
    }

    @Test func doesNotOpen() {
        #expect(!opens(true, nil, "a", false))
        #expect(!opens(true, "b", "a", true))
        #expect(!opens(false, "b", "a", false))
    }
}

/// Identity in place of zlib.
private struct NoCompression: Compressing {
    func compress(_ data: Data) throws -> Data { data }
    func decompress(_ data: Data) throws -> Data { data }
}

struct WatchPayloadTests {
    @Test func aSnapshotGoesAndComesBack() throws {
        let encoded = try WatchPayload.snapshot("{}", version: 7, using: NoCompression())
        #expect(encoded.fitsInteractive)
        #expect(Set(encoded.dictionary.keys) == ["snapshot", "v"])
        let decoded = WatchPayload.decodeSnapshot(encoded.dictionary, using: NoCompression())
        #expect(decoded?.json == "{}")
        #expect(decoded?.version == 7)
        #expect(WatchPayload.decodeSnapshot(["v": 7], using: NoCompression()) == nil)
    }

    @Test func routinesGoBesideTheSnapshot() throws {
        let routines = try WatchPayload.routines("r", using: NoCompression()).dictionary
        let both = try WatchPayload.snapshot("{}", version: 7, using: NoCompression()).dictionary.merging(routines) { $1 }
        #expect(WatchPayload.decodeRoutines(both, using: NoCompression()) == "r")
        #expect(WatchPayload.decodeSnapshot(both, using: NoCompression())?.json == "{}")
        #expect(WatchPayload.decodeRoutines([:], using: NoCompression()) == nil)
    }

    @Test func theMessagesOfTheWatch() throws {
        let encoded = try WatchPayload.messages(events: "e", heart: nil, using: NoCompression())
        #expect(Array(encoded.dictionary.keys) == ["events"])
        let back = WatchPayload.decodeMessages(encoded.dictionary, using: NoCompression())
        #expect(back == WatchPayload.FromWatch(events: "e", heart: nil, live: nil))
        let live = WatchPayload.live("l")
        #expect(WatchPayload.decodeMessages(live.dictionary, using: NoCompression()).live == "l")
    }

    @Test func tooLargeIsReported() throws {
        let interactive = String(repeating: "a", count: WatchPayload.maxInteractiveBytes + 1)
        #expect(try !WatchPayload.snapshot(interactive, version: 1, using: NoCompression()).fitsInteractive)
        let compressed = String(repeating: "a", count: WatchProtocol.maxCompressedBytes + 1)
        #expect(throws: WatchPayloadError.tooLarge) {
            try WatchPayload.snapshot(compressed, version: 1, using: NoCompression())
        }
        let data = Data(repeating: 97, count: WatchProtocol.maxCompressedBytes + 1)
        #expect(WatchPayload.decodeSnapshot(["snapshot": data, "v": 1], using: NoCompression()) == nil)
    }
}

@MainActor
struct WatchPhoneLinkTests {
    private let time = TestScheduler()
    private let values = MemoryKeyValues()

    private func snapshot(_ workout: String?) -> String {
        let w = workout.map { #"{"id":"\#($0)"}"# } ?? "null"
        return #"{"schema":"lifttracker.watch/1","workout":\#(w)}"#
    }

    private var events: String { EventQueue().done(workout: "w", set: "a", load: nil, reps: 1, atMs: 1).message(watch: "x") }
    private var heart: String {
        #"{"schema":"lifttracker.watch-heart/1","watch":"x","workout":"w","samples":[[5,100]]}"#
    }

    @Test func whetherAWorkoutIsRunning() {
        #expect(workoutRunning(#"{"workout":{"id":"w"}}"#) == true)
        #expect(workoutRunning(#"{"workout":null}"#) == false)
        #expect(workoutRunning("{}") == nil)
        #expect(workoutRunning("[1]") == nil)
        #expect(workoutRunning("not json") == nil)
    }

    @Test func snapshotsOverTheLimitAreRefused() {
        #expect(fitsWatch(String(repeating: "a", count: WatchProtocol.maxMessageBytes)))
        #expect(!fitsWatch(String(repeating: "a", count: WatchProtocol.maxMessageBytes + 1)))
        #expect(!fitsWatch(String(repeating: "è", count: WatchProtocol.maxMessageBytes / 2 + 1)))
    }

    @Test func theMessageIsEscapedAsAStringLiteral() {
        let script = eventsScript("{\"a\":\"');\u{2028}\u{2029}\\\n\"}")
        let literal = "\"{\\\"a\\\":\\\"');\\u2028\\u2029\\\\\\n\\\"}\""
        #expect(script == "window.LiftTrackerWatch ? (window.LiftTrackerWatch.receive(\(literal)), true) : false")
    }

    @Test func versionsAlwaysGrowAlsoAfterARestart() {
        let link = WatchPhoneLink(scheduler: time, values: values)
        link.publish(snapshot(nil))
        #expect(link.published?.version == time.nowMs)
        link.publish(snapshot(nil))
        #expect(link.published?.version == time.nowMs + 1)
        let again = WatchPhoneLink(scheduler: time, values: values)
        again.publish(snapshot(nil))
        #expect(again.published?.version == time.nowMs + 2)
        again.publish("not json")
        #expect(again.published?.version == time.nowMs + 2)
        again.forgetSnapshot()
        #expect(again.published == nil)
    }

    @Test func routinesGoOnlyWithTheOptionOnAndAreForgottenWithThePage() {
        let link = WatchPhoneLink(scheduler: time, values: values)
        var sent: [String] = []
        link.onRoutines = { sent.append($0) }
        link.publishRoutines("not json")
        link.setEnabled(false)
        link.publishRoutines(routinesJson())
        #expect(sent == [])
        link.setEnabled(true)
        #expect(sent == [routinesJson()])
        link.forgetSnapshot()
        #expect(link.routines == nil)
    }

    @Test func aWorkoutStartedOnTheWatchDoesNotOpenIt() {
        let link = WatchPhoneLink(scheduler: time, values: values)
        var started = 0
        link.onWorkoutStarted = { done in
            started += 1
            done(true)
        }
        link.publish(#"{"schema":"lifttracker.watch/1","workout":{"id":"a","begun_on":"x"}}"#)
        #expect(started == 0)
        #expect(link.published?.running == true)
    }

    @Test func aNewWorkoutIsReportedOnce() {
        let link = WatchPhoneLink(scheduler: time, values: values)
        var started = 0
        var sent: [Bool] = []
        link.onWorkoutStarted = { done in
            started += 1
            done(true)
        }
        link.onPublish = { sent.append($0.running) }
        link.publish(snapshot("a"))
        link.publish(snapshot("a"))
        link.publish(snapshot(nil))
        link.publish(snapshot("a"))
        #expect(started == 1)
        link.publish(snapshot("b"))
        #expect(started == 2)
        #expect(sent == [true, true, false, true, true])
    }

    @Test func offSendsNothingAndOnCatchesUp() {
        let link = WatchPhoneLink(scheduler: time, values: values)
        #expect(link.enabled)
        link.setEnabled(false)
        var started = 0
        var sent = 0
        var messages = 0
        link.onWorkoutStarted = { done in
            started += 1
            done(true)
        }
        link.onPublish = { _ in sent += 1 }
        link.onMessage = { _ in messages += 1 }
        link.publish(snapshot("a"))
        link.receive(events)
        #expect(started + sent + messages == 0)
        link.setEnabled(true)
        #expect(started == 1 && sent == 1)
        #expect(WatchPhoneLink(scheduler: time, values: values).enabled)
    }

    @Test func theDistanceGoesOutWithTheLatestSnapshotAndEndsWithTheSession() throws {
        let ref = try #require(setRef("0193f000-0000-7000-8000-000000000001", "0193f000-0000-7000-8000-000000000002"))
        let page = #"{"schema":"lifttracker.watch/1","workout":{"id":"\#(ref.workoutId)","sets":[{"id":"\#(ref.setId)"}]}}"#
        let link = WatchPhoneLink(scheduler: time, values: values)
        var sent: [String] = []
        link.onPublish = { sent.append($0.json) }
        link.tellDistance(RecordedDistance(ref: ref, metres: 5))
        #expect(sent.isEmpty)
        link.publish(page)
        link.tellDistance(RecordedDistance(ref: ref, metres: 5))
        link.tellDistance(RecordedDistance(ref: ref, metres: 12))
        #expect(sent.count == 2)
        #expect(sent[0].contains(#""distance_m":5}"#) && sent[1].contains(#""distance_m":12}"#))
        link.tellDistance(nil)
        #expect(sent.count == 2)
        link.publish(page)
        #expect(sent.last == page)
    }

    private func workout(of link: WatchPhoneLink) -> String? {
        link.published.flatMap { runningWorkoutId($0.json) }
    }

    @Test func turningOffOrLosingThePageEndsTheWorkoutOnTheWatch() {
        let link = WatchPhoneLink(scheduler: time, values: values)
        var sent: [PublishedSnapshot] = []
        link.onPublish = { sent.append($0) }
        link.publish(#"{"schema":"lifttracker.watch/1","acks":{"x":3},"heart_acks":{"x":5},"workout":{"id":"a"}}"#)
        link.setEnabled(false)
        #expect(sent.count == 2)
        #expect(sent[1].version > sent[0].version)
        #expect(!sent[1].running)
        #expect(sent[1].json == #"{"schema":"lifttracker.watch/1","acks":{"x":3},"heart_acks":{"x":5},"workout":null}"#)
        link.setEnabled(false)
        link.forgetSnapshot()
        #expect(sent.count == 2)
        link.publish(snapshot("a"))
        #expect(sent.count == 2)
        link.setEnabled(true)
        #expect(sent.count == 3 && sent[2].running && sent[2].version > sent[1].version)
        // Also after the app was started again, before any page.
        let again = WatchPhoneLink(scheduler: time, values: values)
        again.onPublish = { sent.append($0) }
        again.forgetSnapshot()
        #expect(sent.count == 4 && !sent[3].running && workout(of: again) == nil)
        again.forgetSnapshot()
        #expect(sent.count == 4)
    }

    @Test func aWorkoutCountsAsOpenedOnlyOnceTheWatchAppStarted() {
        let link = WatchPhoneLink(scheduler: time, values: values)
        var answers: [@MainActor (Bool) -> Void] = []
        link.onWorkoutStarted = { answers.append($0) }
        link.publish(snapshot("a"))
        link.publish(snapshot("a"))
        #expect(answers.count == 1)
        answers[0](false)
        link.publish(snapshot("a"))
        #expect(answers.count == 1)
        link.retryOpen()
        #expect(answers.count == 2)
        answers[1](true)
        link.retryOpen()
        link.publish(snapshot("a"))
        #expect(answers.count == 2)
    }

    @Test func theLatestOfEachWaitsForThePage() {
        let link = WatchPhoneLink(scheduler: time, values: values)
        var seen: [String] = []
        link.onMessage = { seen.append($0) }
        link.receive(events + " ")
        link.receive(heart)
        link.receive(events)
        #expect(seen.count == 3)

        var handed: [String] = []
        var answers: [@MainActor (Bool) -> Void] = []
        link.deliver = { message, done in
            handed.append(message)
            answers.append(done)
        }
        #expect(handed == [events, heart])
        link.flush()
        #expect(handed.count == 2)
        answers[0](true)
        answers[1](false)
        link.flush()
        #expect(handed == [events, heart, heart])

        // A newer one that arrives while the old one is being handed over follows it.
        link.receive(heart + " ")
        answers[2](true)
        #expect(handed.last == heart + " ")
        answers[3](true)
        link.flush()
        #expect(handed.count == 4)
    }

    @Test func aNewPageGetsWhatTheOldOneNeverAnswered() {
        let link = WatchPhoneLink(scheduler: time, values: values)
        var old: [@MainActor (Bool) -> Void] = []
        link.deliver = { _, done in old.append(done) }
        link.receive(events)
        var handed = 0
        link.deliver = { _, _ in handed += 1 }
        #expect(handed == 1)
        old[0](true)
        link.deliver = { _, _ in handed += 1 }
        #expect(handed == 2)
    }

    @Test func theLiveValueIsFreshFor10Seconds() {
        let link = WatchPhoneLink(scheduler: time, values: values)
        var messages = 0
        link.onMessage = { _ in messages += 1 }
        link.receive(WatchLive.message(watch: "x", reading: LiveReading(bpm: 120, atMs: 1)))
        #expect(messages == 0)
        #expect(link.live == LiveHeart(bpm: 120, atElapsedMs: time.elapsedMs))
        time.advance(9_999)
        #expect(link.freshBpm == 120)
        time.advance(1)
        #expect(link.freshBpm == nil)
    }
}
