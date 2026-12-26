// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct HostCallTests {
    private let a = "0192f3a4-0000-7000-8000-000000000001"
    private let b = "0192f3a4-0000-7000-8000-000000000002"

    private func parse(_ text: String) -> HostCall? {
        HostCall.parse(prompt: "lifttracker-host", defaultText: text)
    }

    @Test func everyMethodOfTheContract() {
        let ids = "[\"\(a)\",\"\(b)\"]"
        #expect(parse(#"{"m":"token","a":[]}"#) == .token)
        #expect(parse(#"{"m":"restStart","a":[1090000,"Squat","x 5"]}"#)
            == .restStart(endEpochMs: 1_090_000, title: "Squat", text: "x 5"))
        #expect(parse(#"{"m":"restSince","a":[970000]}"#) == .restSince(startEpochMs: 970_000))
        #expect(parse(#"{"m":"restStop","a":[]}"#) == .restStop)
        #expect(parse(#"{"m":"watchPublish","a":["{}"]}"#) == .watchPublish(json: "{}"))
        #expect(parse("{\"m\":\"treadmillOpen\",\"a\":\(ids)}") == .treadmillOpen(workoutId: a, setId: b))
        #expect(parse("{\"m\":\"machineOpen\",\"a\":[\"\(a)\",\"\(b)\",\"rower\"]}")
            == .machineOpen(workoutId: a, setId: b, kind: .rower))
        #expect(parse("{\"m\":\"machineOpen\",\"a\":[\"\(a)\",\"\(b)\",\"sled\"]}") == nil)
        #expect(parse(#"{"m":"treadmillTake","a":[]}"#) == .treadmillTake)
        #expect(parse(#"{"m":"treadmillRecording","a":[]}"#) == .treadmillRecording)
        #expect(parse("{\"m\":\"treadmillDone\",\"a\":\(ids)}") == .treadmillDone(workoutId: a, setId: b))
        #expect(parse("{\"m\":\"treadmillUndone\",\"a\":\(ids)}") == .treadmillUndone(workoutId: a, setId: b))
        #expect(parse(#"{"m":"ownTabs","a":[]}"#) == .ownTabs)
        #expect(parse(#"{"m":"settingsOpen"}"#) == .settingsOpen)
        #expect(parse(#"{"m":"units","a":["imperial"]}"#) == .units(system: "imperial"))
    }

    @Test func otherPromptsAndBadArgumentsAreRefused() {
        #expect(HostCall.parse(prompt: "Your name?", defaultText: #"{"m":"token"}"#) == nil)
        #expect(HostCall.parse(prompt: "lifttracker-host", defaultText: nil) == nil)
        #expect(parse("not json") == nil)
        #expect(parse(#"{"m":"format","a":[]}"#) == nil)
        #expect(parse(#"{"m":"treadmillOpen","a":["1","2"]}"#) == nil)
        #expect(parse("{\"m\":\"treadmillDone\",\"a\":[\"\(a)\"]}") == nil)
        #expect(parse(#"{"m":"watchPublish","a":[5]}"#) == nil)
        let big = String(repeating: "x", count: 512 * 1024 + 1)
        #expect(parse("{\"m\":\"watchPublish\",\"a\":[\"\(big)\"]}") == nil)
    }

    @Test func aRestWithoutATimeStillReplaces() {
        guard case .restStart(let end, let title, _) = parse(#"{"m":"restStart","a":[null]}"#) else {
            Issue.record("not a rest")
            return
        }
        #expect(end.isNaN && title == "")
    }

    @Test func onlyTheReadsReturnAValue() {
        #expect(HostCall.token.returnsValue && HostCall.treadmillTake.returnsValue)
        #expect(HostCall.treadmillRecording.returnsValue && !HostCall.restStop.returnsValue)
    }

    @Test func theScriptNamesEveryMethod() {
        for method in ["token", "restSince", "restStart", "restStop", "watchPublish", "treadmillOpen", "machineOpen",
                       "treadmillTake", "treadmillRecording", "treadmillDone", "treadmillUndone",
                       "ownTabs", "settingsOpen", "units"] {
            #expect(hostScript.contains("\n      \(method): "))
        }
    }
}
