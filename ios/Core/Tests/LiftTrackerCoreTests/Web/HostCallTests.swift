// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct HostCallTests {
    private let a = "0192f3a4-0000-7000-8000-000000000001"
    private let b = "0192f3a4-0000-7000-8000-000000000002"

    private func parse(_ text: String) -> HostCall? {
        HostCall.parse(text)
    }

    @Test func everyMethodOfTheContract() {
        let ids = "[\"\(a)\",\"\(b)\"]"
        #expect(parse(#"{"m":"restStart","a":[1090000,"Squat","x 5"]}"#)
            == .restStart(endEpochMs: 1_090_000, title: "Squat", text: "x 5"))
        #expect(parse(#"{"m":"restSince","a":[970000]}"#) == .restSince(startEpochMs: 970_000))
        #expect(parse(#"{"m":"restStop","a":[]}"#) == .restStop)
        #expect(parse(#"{"m":"watchPublish","a":["{}"]}"#) == .watchPublish(json: "{}"))
        #expect(parse(#"{"m":"watchRoutines","a":["{}"]}"#) == .watchRoutines(json: "{}"))
        #expect(parse("{\"m\":\"treadmillOpen\",\"a\":\(ids)}") == .treadmillOpen(workoutId: a, setId: b))
        #expect(parse("{\"m\":\"machineOpen\",\"a\":[\"\(a)\",\"\(b)\",\"rower\"]}")
            == .machineOpen(workoutId: a, setId: b, kind: .rower))
        #expect(parse("{\"m\":\"machineOpen\",\"a\":[\"\(a)\",\"\(b)\",\"sled\"]}") == nil)
        #expect(parse(#"{"m":"treadmillTaken","a":["{}"]}"#) == .treadmillTaken(result: "{}"))
        #expect(parse("{\"m\":\"treadmillDone\",\"a\":\(ids)}") == .treadmillDone(workoutId: a, setId: b))
        #expect(parse("{\"m\":\"treadmillUndone\",\"a\":\(ids)}") == .treadmillUndone(workoutId: a, setId: b))
        #expect(parse(#"{"m":"ownTabs","a":[]}"#) == .ownTabs)
        #expect(parse(#"{"m":"settingsOpen"}"#) == .settingsOpen)
        #expect(parse(#"{"m":"serverOpen","a":[]}"#) == .serverOpen)
        #expect(parse(#"{"m":"settingsShow","a":["watch"]}"#) == .settingsShow(.watch))
        #expect(parse(#"{"m":"settingsShow","a":["later"]}"#) == .settingsShow(nil))
        #expect(parse(#"{"m":"settingsShow"}"#) == .settingsShow(nil))
        #expect(parse(#"{"m":"units","a":["imperial"]}"#) == .units(system: "imperial"))
        #expect(parse(#"{"m":"saveFile","a":["a.json","{}"]}"#) == .saveFile(name: "a.json", json: "{}"))
        #expect(parse(#"{"m":"copyKeep","a":["{}"]}"#) == .copyKeep(json: "{}"))
        #expect(parse(#"{"m":"copyKeep","a":[""]}"#) == .copyKeep(json: ""))
        #expect(parse(#"{"m":"phoneAsk","a":["Alex",""]}"#) == .phoneAsk(name: "Alex", again: false))
        #expect(parse(#"{"m":"phoneAsk","a":["Alex","yes"]}"#) == .phoneAsk(name: "Alex", again: true))
        #expect(parse(#"{"m":"copyTaken","a":[]}"#) == .copyTaken)
        #expect(parse(#"{"m":"leaveServer","a":["{}","yes"]}"#) == .leaveServer(json: "{}", complete: true))
        #expect(parse(#"{"m":"leaveServer","a":["[]",""]}"#) == .leaveServer(json: nil, complete: false))
        #expect(parse(#"{"m":"handDone","a":[]}"#) == .handDone)
        #expect(parse(#"{"m":"unsent","a":[3]}"#) == .unsent(count: 3))
        #expect(parse(#"{"m":"unsent","a":[-1]}"#) == .unsent(count: 0))
        #expect(parse(#"{"m":"unsent","a":[null]}"#) == nil)
    }

    @Test func unknownMethodsAndBadArgumentsAreRefused() {
        #expect(parse("not json") == nil)
        #expect(parse(#"{"m":"format","a":[]}"#) == nil)
        #expect(parse(#"{"m":"treadmillOpen","a":["1","2"]}"#) == nil)
        #expect(parse("{\"m\":\"treadmillDone\",\"a\":[\"\(a)\"]}") == nil)
        #expect(parse(#"{"m":"watchPublish","a":[5]}"#) == nil)
        #expect(parse(#"{"m":"watchRoutines","a":[""]}"#) == nil)
        let big = String(repeating: "x", count: 512 * 1024 + 1)
        #expect(parse("{\"m\":\"watchPublish\",\"a\":[\"\(big)\"]}") == nil)
    }

    @Test func aFileMayBeMuchLargerThanASnapshot() {
        let large = String(repeating: "x", count: 5 * 1024 * 1024)
        #expect(parse("{\"m\":\"copyKeep\",\"a\":[\"\(large)\"]}") == .copyKeep(json: large))
        #expect(parse("{\"m\":\"saveFile\",\"a\":[\"a\",\"\(large)\"]}") == .saveFile(name: "a", json: large))
    }

    @Test func aFileThatCannotBeWrittenIsStillAnswered() {
        let endless = String(repeating: "x", count: HostCall.maxFileBytes + 1)
        #expect(parse("{\"m\":\"saveFile\",\"a\":[\"a\",\"\(endless)\"]}") == .saveFile(name: "a", json: nil))
        #expect(parse(#"{"m":"saveFile","a":["a",""]}"#) == .saveFile(name: "a", json: nil))
        #expect(parse("{\"m\":\"copyKeep\",\"a\":[\"\(endless)\"]}") == nil)
        #expect(parse(#"{"m":"copyKeep","a":[]}"#) == nil)
    }

    @Test func aRestWithoutATimeStillReplaces() {
        guard case .restStart(let end, let title, _) = parse(#"{"m":"restStart","a":[null]}"#) else {
            Issue.record("not a rest")
            return
        }
        #expect(end.isNaN && title == "")
    }

    @Test func theScriptNamesEveryMethod() {
        let page = WebOrigin(scheme: "https", host: "gym.example.org", port: 443)
        let script = hostScript(for: page, values: HostValues(token: "", result: "", recording: "", copy: ""))
        for method in ["token", "restSince", "restStart", "restStop", "watchPublish", "watchRoutines", "treadmillOpen", "machineOpen",
                       "treadmillTake", "treadmillRecording", "treadmillDone", "treadmillUndone",
                       "ownTabs", "settingsOpen", "settingsSubjects", "settingsShow", "serverOpen", "units", "unsent",
                       "saveFile", "shareText",
                       "copyKeep", "copyRead", "phoneState", "phoneAsk", "copyTaken", "leaveServer", "handRead", "handDone"] {
            #expect(script.contains("\n      \(method): "))
        }
        #expect(script.contains(#"return "watch machines health app";"#))
    }
}
