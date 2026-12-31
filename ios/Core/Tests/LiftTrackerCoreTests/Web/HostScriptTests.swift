// SPDX-License-Identifier: AGPL-3.0-or-later
#if canImport(JavaScriptCore)
import JavaScriptCore
@testable import LiftTrackerCore
import Testing

/// The script in a page made of the few things it uses. Only on a Mac: Linux has no JavaScriptCore.
struct HostScriptTests {
    private let page = WebOrigin(scheme: "https", host: "gym.example.org", port: 443)

    private func open(_ values: HostValues, protocol scheme: String = "https:", host: String = "gym.example.org") throws -> JSContext {
        let context = try #require(JSContext())
        context.evaluateScript("""
        var window = this, sent = [];
        window.top = window;
        var location = { protocol: "\(scheme)", hostname: "\(host)", port: "" };
        window.webkit = { messageHandlers: { lifttrackerHost: { postMessage: function (text) { sent.push(text); } } } };
        """)
        context.evaluateScript(hostScript(for: page, values: values))
        #expect(context.exception == nil)
        return context
    }

    private func text(_ context: JSContext, _ script: String) -> String? { context.evaluateScript(script)?.toString() }

    private let values = HostValues(token: "lt_1", result: "r1", recording: "", copy: "a \"b\" </script> HOST_VALUES \u{2028}è")

    @Test func thePageReadsWhatTheAppGave() throws {
        let context = try open(values)
        #expect(text(context, "LiftTrackerHost.token()") == "lt_1")
        #expect(text(context, "LiftTrackerHost.copyRead()") == values.copy)
        #expect(text(context, "sent.length") == "0", "nothing is asked")
    }

    @Test func aResultIsTakenOnce() throws {
        let context = try open(values)
        #expect(text(context, "LiftTrackerHost.treadmillTake()") == "r1")
        #expect(text(context, "LiftTrackerHost.treadmillTake()") == "")
        let sent = try #require(text(context, "sent[0]"))
        #expect(HostCall.parse(sent) == .treadmillTaken(result: "r1"))
        // The app says it again before it heard; then there is a new one.
        context.evaluateScript("var told = 0; window.LiftTrackerTreadmill = { changed: function () { told++; } };")
        context.evaluateScript(treadmillChangedScript(result: "r1", recording: "set"))
        #expect(text(context, "LiftTrackerHost.treadmillTake()") == "")
        #expect(text(context, "LiftTrackerHost.treadmillRecording() + told") == "set1")
        context.evaluateScript(treadmillChangedScript(result: "r2", recording: ""))
        #expect(text(context, "LiftTrackerHost.treadmillTake()") == "r2")
    }

    @Test func aCopyIsReadBackAndSent() throws {
        let context = try open(values)
        context.evaluateScript("LiftTrackerHost.copyKeep('{}')")
        #expect(text(context, "LiftTrackerHost.copyRead()") == "{}")
        #expect(HostCall.parse(try #require(text(context, "sent[0]"))) == .copyKeep(json: "{}"))
    }

    @Test func theCopyComesWithAYes() throws {
        let context = try open(HostValues(token: "lt_1", result: "", recording: "", copy: "", phone: "data"))
        context.evaluateScript("var heard = ''; window.LiftTrackerPhone = { answered: function (a) { heard += a; } };")
        #expect(text(context, "LiftTrackerHost.phoneState()") == "data")
        context.evaluateScript(phoneAnsweredScript(copy: nil))
        #expect(text(context, "heard + LiftTrackerHost.copyRead()") == "no")
        context.evaluateScript(phoneAnsweredScript(copy: values.copy))
        #expect(text(context, "heard") == "noyes")
        #expect(text(context, "LiftTrackerHost.copyRead()") == values.copy)
        context.evaluateScript("LiftTrackerHost.copyTaken()")
        #expect(text(context, "LiftTrackerHost.phoneState()") == "empty")
    }

    @Test func whatAServerLeftIsReadUntilItIsStored() throws {
        let context = try open(HostValues(token: "", result: "", recording: "", copy: "", hand: "{}"))
        #expect(text(context, "LiftTrackerHost.phoneState() + LiftTrackerHost.handRead()") == "{}")
        context.evaluateScript("LiftTrackerHost.handDone()")
        #expect(text(context, "LiftTrackerHost.handRead()") == "")
    }

    @Test func anotherOriginFindsNothing() throws {
        for (scheme, host) in [("http:", "gym.example.org"), ("https:", "example.org")] {
            let context = try open(values, protocol: scheme, host: host)
            #expect(text(context, "typeof window.LiftTrackerHost") == "undefined")
        }
    }

    @Test func thePageInsideTheAppIsKnown() throws {
        let context = try #require(JSContext())
        context.evaluateScript("""
        var window = this;
        window.top = window;
        var location = { protocol: "lifttracker-app:", hostname: "local", port: "" };
        window.webkit = { messageHandlers: { lifttrackerHost: {} } };
        """)
        context.evaluateScript(hostScript(for: try #require(WebOrigin.ofPage(PhonePage.url)), values: values))
        #expect(text(context, "LiftTrackerHost.copyRead()") == values.copy)
    }
}
#endif
