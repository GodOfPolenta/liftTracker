// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct WatchSnapshotTests {
    @Test func readsASnapshotAndIgnoresUnknownKeys() throws {
        let snapshot = try #require(WatchSnapshot.parse("""
        {"schema":"lifttracker.watch/1","later":1,"acks":{"4f1c2a9be07d":12},"workout":{
        "id":"w","name":"Push","rest_end_ms":1797955200000,"loads":[[2,4.5]],
        "exercises":[{"name":"Press","weighted":true,"load_label":"kg","reps_label":"reps","loads":0}],
        "sets":[{"id":"s","ex":0,"label":"1/1","type":"normal","target":"8–10","load":20,"reps":10,
        "rest_s":120,"done":false,"x":[]}]}}
        """))
        #expect(snapshot.acks == ["4f1c2a9be07d": 12])
        let workout = try #require(snapshot.workout)
        #expect(workout.restEndMs == 1_797_955_200_000)
        #expect(workout.loads == [[2.0, 4.5]])
        #expect(workout.sets == [SnapshotSet(id: "s", ex: 0, label: "1/1", type: "normal", target: "8–10",
                                             load: 20, reps: 10, restS: 120, done: false)])
    }

    @Test func speedIsFalseWhenAbsentAndCountFalseMeansNoReps() throws {
        let snapshot = WatchSnapshot.parse("""
        {"schema":"lifttracker.watch/1","workout":{"id":"w","sets":[],
        "exercises":[{"name":"Squat","speed":true},{"name":"Plank","count":false}]}}
        """)
        let exercises = try #require(snapshot?.workout?.exercises)
        #expect(exercises.map(\.speed) == [true, false])
        #expect(exercises.map(\.noReps) == [false, true])
    }

    @Test func theGroupIsReadAndNilWhenAbsent() {
        let snapshot = WatchSnapshot.parse("""
        {"schema":"lifttracker.watch/1","workout":{"id":"w","sets":[],
        "exercises":[{"name":"Press","group":"Superset 1/2"},{"name":"Squat"}]}}
        """)
        #expect(snapshot?.workout?.exercises.map(\.group) == ["Superset 1/2", nil])
    }

    @Test func repsFollowIsReadAndFalseWhenAbsent() {
        let snapshot = WatchSnapshot.parse("""
        {"schema":"lifttracker.watch/1","workout":{"id":"w","exercises":[{"name":"Press"}],
        "sets":[{"id":"a","ex":0,"reps_follow":true},{"id":"b","ex":0}]}}
        """)
        #expect(snapshot?.workout?.sets.map(\.repsFollow) == [true, false])
    }

    @Test func recordingIsReadAndFalseWhenAbsent() {
        let snapshot = WatchSnapshot.parse("""
        {"schema":"lifttracker.watch/1","workout":{"id":"w","exercises":[{"name":"Treadmill"}],
        "sets":[{"id":"a","ex":0,"recording":true},{"id":"b","ex":0}]}}
        """)
        #expect(snapshot?.workout?.sets.map(\.recording) == [true, false])
    }

    @Test func noWorkoutInProgress() throws {
        let snapshot = try #require(WatchSnapshot.parse(#"{"schema":"lifttracker.watch/1","acks":{},"workout":null}"#))
        #expect(snapshot.workout == nil)
    }

    @Test func malformedOrOfAnotherMajorVersion() {
        let set = #"{"id":"s","ex":1}"#
        for json in [
            "",
            "[]",
            "{}",
            #"{"schema":"lifttracker.watch/2","workout":null}"#,
            #"{"schema":"lifttracker.watch/1"}"#,
            #"{"schema":"lifttracker.watch/1","workout":{"id":"w"}}"#,
            #"{"schema":"lifttracker.watch/1","workout":{"id":"w","exercises":[],"sets":[\#(set)]}}"#,
            #"{"schema":"lifttracker.watch/1","acks":{"a":"x"},"workout":null}"#,
            #"{"schema":"lifttracker.watch/1","workout":null} x"#,
            String(repeating: "[", count: 100_000),
        ] {
            #expect(WatchSnapshot.parse(json) == nil, "\(json.prefix(120))")
        }
        #expect(WatchSnapshot.parse(#"{"schema":"lifttracker.watch/1.2","workout":null}"#) != nil)
    }

    @Test func hugeNumbersDoNotTrap() {
        let snapshot = WatchSnapshot.parse("""
        {"schema":"lifttracker.watch/1","workout":{"id":"w","rest_end_ms":1e300,"exercises":[{"name":"P"}],
        "sets":[{"id":"a","ex":0,"reps":1e300,"rest_s":-1e300}]}}
        """)
        #expect(snapshot?.workout?.sets.first?.reps == Int(Int32.max))
    }

    @Test func eventsMessageAndBack() {
        let queue = EventQueue()
            .done(workout: "w", set: "s", load: 22, reps: 9, atMs: 5)
            .done(workout: "w", set: "t", load: nil, reps: nil, atMs: 6)
            .undo(workout: "w", set: "s", atMs: 7)
        #expect(EventQueue.parseEvents(queue.message(watch: "4f1c2a9be07d")) == queue.events)
        #expect(EventQueue().done(workout: "w", set: "s", load: 22, reps: 9, atMs: 5).message(watch: "a")
            == #"{"schema":"lifttracker.watch-events/1","watch":"a","events":["#
            + #"{"seq":1,"workout":"w","set":"s","type":"done","load":22,"reps":9,"at_ms":5}]}"#)
    }

    @Test func pushesAreSentRoundedAndOnlyWhenThereAre() {
        let measured = [WatchPush(startMs: 4_000, durationS: 0.9200000001, strokeM: 0.38049),
                        WatchPush(startMs: 8_000, durationS: 1, strokeM: 0.3726)]
        let queue = EventQueue()
            .done(workout: "w", set: "a", load: 20, reps: 3, atMs: 9_000, pushes: measured)
            .done(workout: "w", set: "b", load: 20, reps: 10, atMs: 12_000)
        let message = queue.message(watch: "a")
        #expect(message.contains(#""reps":3,"pushes":[[4000,0.92,0.38],[8000,1,0.373]],"at_ms":9000"#))
        #expect(message.contains(#""reps":10,"at_ms":12000"#))
        let events = EventQueue.parseEvents(message) ?? []
        #expect(events.first?.pushes == [WatchPush(startMs: 4_000, durationS: 0.92, strokeM: 0.38),
                                         WatchPush(startMs: 8_000, durationS: 1, strokeM: 0.373)])
        #expect(events.last == queue.events[1])
        #expect(EventQueue.parseEvents(message.replacingOccurrences(of: ",0.38]", with: "]")) == nil)
    }

    @Test func onlyASetToDoOfAnExerciseWithSpeedIsMeasured() {
        let snapshot = WatchSnapshot.parse("""
        {"schema":"lifttracker.watch/1","workout":{"id":"w",
        "exercises":[{"name":"Squat","speed":true},{"name":"Curl"}],
        "sets":[{"id":"a","ex":0,"reps":10},{"id":"b","ex":1,"reps":10}]}}
        """)
        func measured(_ queue: EventQueue) -> String? {
            WatchWorkout.toMeasure(WatchWorkout.view(snapshot: snapshot, queue: queue, watch: "me"))?.id
        }
        #expect(measured(EventQueue()) == "a")
        #expect(measured(EventQueue().done(workout: "w", set: "a", load: 20, reps: 10, atMs: 0)) == nil)
        #expect(WatchWorkout.toMeasure(nil) == nil)
    }

    @Test func aQueueStoredByThePreviousVersionIsStillRead() throws {
        let stored = #"{"events":[{"seq":1,"workout":"w","set":"a","type":"done","load":20,"reps":10,"#
            + #""counted":9,"started_ms":4000,"at_ms":5}]}"#
        let events = try #require(EventQueue.parseEvents(stored))
        #expect(events.map(\.reps) == [10])
    }

    @Test func textIsEscapedAndReadBack() {
        let id = "a\"\\\n\u{1}è🙂"
        let queue = EventQueue().undo(workout: id, set: "s", atMs: 1)
        #expect(EventQueue.parseEvents(queue.message(watch: "w"))?.first?.workout == id)
        #expect(EventQueue.parseEvents(
            #"{"events":[{"seq":1,"workout":"\ud83d\ude42","set":"s","type":"undo","at_ms":1}]}"#)?
            .first?.workout == "🙂")
    }

    @Test func anIconIsANameOrAFolderAndAName() throws {
        func icon(_ json: String) throws -> String? {
            let text = #"{"schema":"lifttracker.watch/1","acks":{},"workout":{"id":"w","name":"W","rest_end_ms":null,"loads":[],"#
                + #""exercises":[{"name":"A","weighted":true,"load_label":"kg","reps_label":"reps","loads":null\#(json)}],"#
                + #""sets":[{"id":"a","ex":0,"label":"1/1","type":"normal","target":null,"load":1,"reps":1,"rest_s":1,"done":false}]}}"#
            return try #require(WatchSnapshot.parse(text)?.workout).exercises[0].icon
        }
        #expect(try icon("") == nil)
        #expect(try icon(#","icon":"back-squat""#) == "back-squat")
        #expect(try icon(#","icon":"woman/back-squat""#) == "woman/back-squat")
        for bad in ["../a", "a/b/c", "", "/a", "a.webp", "a b"] {
            #expect(try icon(#","icon":"\#(bad)""#) == nil)
        }
    }
}
