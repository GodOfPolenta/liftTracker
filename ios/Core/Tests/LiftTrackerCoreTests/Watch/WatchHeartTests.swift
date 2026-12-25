// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct WatchHeartTests {
    private func sample(_ time: Int64, _ bpm: Double) -> HeartSample { HeartSample(time: time, bpm: bpm) }

    @Test func meansOfWindowsAlignedToUnixTimeRoundedToATenth() {
        var sampler = HeartSampler()
        #expect(sampler.add(atMs: 1_002_000, bpm: 100) == nil)
        #expect(sampler.add(atMs: 1_003_000, bpm: 101) == nil)
        #expect(sampler.add(atMs: 1_004_999, bpm: 101) == nil)
        #expect(sampler.add(atMs: 1_005_000, bpm: 120) == sample(1_000, 100.7))
        #expect(sampler.flush(nowMs: 1_009_999) == nil)
        #expect(sampler.flush(nowMs: 1_010_000) == sample(1_005, 120))
        #expect(sampler.flush(nowMs: 1_020_000) == nil)
    }

    @Test func readingsDeliveredTogetherAfterAPauseFillTheWindowsTheyWereMeasuredIn() {
        let now: Int64 = 1_060_000
        let nowNs: Int64 = 500_000_000_000
        var sampler = HeartSampler()
        let samples = [30, 25, 20, 15].compactMap { (secondsAgo: Int64) -> HeartSample? in
            let age = readingAgeMs(eventNs: nowNs - secondsAgo * 1_000_000_000, nowNs: nowNs)
            return sampler.add(atMs: now - age, bpm: 100 + Double(secondsAgo))
        }
        #expect(samples == [sample(1_030, 130), sample(1_035, 125), sample(1_040, 120)])
        #expect(sampler.flush(nowMs: now) == sample(1_045, 115))
    }

    @Test func anAgeThatCannotBeTrueCountsAsNone() {
        #expect(readingAgeMs(eventNs: 2_000_000, nowNs: 1_000_000) == 0)
        #expect(readingAgeMs(eventNs: 0, nowNs: 3_600_000_000_000) == 0)
        #expect(readingAgeMs(eventNs: 1_000_000, nowNs: 2_000_000) == 1)
    }

    @Test func invalidReadingsAndEmptyWindowsGiveNothing() {
        var sampler = HeartSampler()
        #expect(sampler.add(atMs: 1_000_000, bpm: 0) == nil)
        #expect(sampler.add(atMs: 1_000_000, bpm: -3) == nil)
        #expect(sampler.add(atMs: 1_000_000, bpm: .nan) == nil)
        #expect(sampler.finish() == nil)
    }

    @Test func timesStayIncreasingWhenTheClockIsSetBack() {
        var sampler = HeartSampler(lastTime: 1_000)
        _ = sampler.add(atMs: 1_001_000, bpm: 90)
        #expect(sampler.finish() == nil)
        _ = sampler.add(atMs: 1_006_000, bpm: 91)
        #expect(sampler.add(atMs: 500_000, bpm: 92) == sample(1_005, 91))
        #expect(sampler.add(atMs: 1_007_000, bpm: 93) == nil)
        #expect(sampler.finish() == nil)
        _ = sampler.add(atMs: 1_010_000, bpm: 94)
        #expect(sampler.finish() == sample(1_010, 94))
    }

    @Test func bufferAcknowledgesKeepsTheNewestTimeAndAtMost12Hours() {
        var buffer = HeartBuffer()
        for i in 1...(HeartBuffer.maxSamples + 2) { buffer.append(workout: "w", sample: sample(Int64(i) * 5, 100)) }
        #expect(buffer.entries.count == 8_640)
        #expect(buffer.entries.first?.sample.time == 15)
        #expect(buffer.add(workout: "w", sample: sample(10, 100)) == buffer)
        #expect(buffer.acknowledge(nil) == buffer)
        let none = buffer.acknowledge(buffer.lastTime)
        #expect(none.entries.isEmpty)
        #expect(none.lastTime == buffer.lastTime)
        #expect(none.message(watch: "a") == nil)
    }

    @Test func messageHoldsTheOldestWorkoutOnlyAtMost720Samples() throws {
        let two = HeartBuffer().add(workout: "a", sample: sample(5, 128)).add(workout: "a", sample: sample(10, 130.5))
        #expect(two.add(workout: "b", sample: sample(15, 90)).message(watch: "x")
            == #"{"schema":"lifttracker.watch-heart/1","watch":"x","workout":"a","samples":[[5,128],[10,130.5]]}"#)
        var long = HeartBuffer()
        for i in 1...800 { long.append(workout: "a", sample: sample(Int64(i) * 5, 100)) }
        let message = try #require(long.message(watch: "x"))
        #expect(message.hasSuffix("[3600,100]]}"))
        #expect(long.acknowledge(3_600).entries.count == 80)
    }

    @Test func storedAndReadAgainBrokenLinesSkipped() {
        let buffer = HeartBuffer().add(workout: "a", sample: sample(5, 128)).add(workout: "b", sample: sample(10, 130.5))
        #expect(HeartBuffer.parse(buffer.serialise()) == buffer)
        let appended = buffer.serialise() + HeartBuffer.line(HeartEntry(workout: "b", sample: sample(15, 99)))
        #expect(HeartBuffer.parse(appended) == buffer.add(workout: "b", sample: sample(15, 99)))
        #expect(HeartBuffer.parse(buffer.serialise() + "[20,12") == buffer)
        let empty = buffer.acknowledge(10)
        #expect(HeartBuffer.parse(empty.serialise()) == empty)
        #expect(HeartBuffer.parse("") == HeartBuffer())
    }

    @Test func liveMessageAndBackNothingElseIsOne() throws {
        let reading = LiveReading(bpm: 131, atMs: 1_797_955_088_000)
        let message = WatchLive.message(watch: "x", reading: reading)
        #expect(message == #"{"schema":"lifttracker.watch-live/1","watch":"x","bpm":131,"at_ms":1797955088000}"#)
        #expect(WatchLive.parse(message) == reading)
        let heart = try #require(HeartBuffer().add(workout: "a", sample: sample(5, 1)).message(watch: "x"))
        for other in ["", "[]", "{}", EventQueue().message(watch: "x"), heart,
                      #"{"schema":"lifttracker.watch-live/1","bpm":"a","at_ms":1}"#] {
            #expect(WatchLive.parse(other) == nil, "\(other)")
        }
    }

    @Test func heartAcknowledgementsOfASnapshotAbsentIsEmpty() {
        let start = #"{"schema":"lifttracker.watch/1","workout":null"#
        #expect(WatchSnapshot.parse(start + "}")?.heartAcks == [:])
        #expect(WatchSnapshot.parse(start + #","heart_acks":{"a":7}}"#)?.heartAcks == ["a": 7])
    }
}

struct WatchOutboxTests {
    private func drain(_ outbox: inout WatchOutbox) -> [String] {
        var messages: [String] = []
        while let next = outbox.next() {
            outbox.sent()
            messages.append(next.message)
        }
        return messages
    }

    @Test func eventsFirstThenHeartThenLiveTheLatestOfEach() {
        var outbox = WatchOutbox()
        outbox.put(.live, "live 1")
        outbox.put(.heart, "heart")
        outbox.put(.live, "live 2")
        outbox.put(.events, "events")
        #expect(drain(&outbox) == ["events", "heart", "live 2"])
        #expect(outbox.next() == nil)
    }

    @Test func aMessageBegunIsFinishedBeforeAnythingElse() {
        var outbox = WatchOutbox()
        outbox.put(.heart, "heart 1")
        _ = outbox.next()
        outbox.put(.events, "events")
        outbox.put(.heart, "heart 2")
        #expect(drain(&outbox) == ["heart 1", "events", "heart 2"])
    }

    @Test func aMessageNotSentIsOfferedAgainAndClearForgetsEverything() {
        var outbox = WatchOutbox()
        outbox.put(.events, "events")
        #expect(outbox.next()?.message == "events")
        #expect(outbox.next()?.message == "events")
        outbox.clear()
        #expect(outbox.next() == nil)
    }
}
