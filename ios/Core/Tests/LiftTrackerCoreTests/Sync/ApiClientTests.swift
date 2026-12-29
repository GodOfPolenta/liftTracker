// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Answers with `code`, or fails like an unreachable server, and keeps what was asked.
final class FakeTransport: HttpTransport, @unchecked Sendable {
    var code: Int? = 200
    var answer = ""
    var requests: [URLRequest] = []

    var bodies: [String] { requests.map { String(decoding: $0.httpBody ?? Data(), as: UTF8.self) } }

    func answer(to request: URLRequest) async throws -> (code: Int, body: Data) {
        requests.append(request)
        guard let code else { throw URLError(.cannotConnectToHost) }
        return (code, Data(answer.utf8))
    }
}

struct ApiClientTests {
    private let transport = FakeTransport()
    private var api: ApiClient { ApiClient(transport: transport) }
    private let config = ServerConfig(url: "http://server:8000/", token: "lt_secret")

    @Test func theConnectionCheckReadsOneWorkout() async {
        #expect(await api.testConnection(config).status == .ok)
        let request = transport.requests[0]
        #expect(request.url?.absoluteString == "http://server:8000/api/v1/workouts?limit=1")
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer lt_secret")
        transport.code = 401
        #expect(await api.testConnection(config) == (.unauthorized, 401))
        transport.code = nil
        #expect(await api.testConnection(config) == (.unreachable, nil))
    }

    @Test func uploads() async {
        #expect(await api.putCardio(config, sessionId: "0192f3a4-1", json: "{}") == HttpResult(code: 200))
        _ = await api.postHealthRecords(config, json: "[]")
        _ = await api.postEvent(config, event: BeltEvents.opened)
        #expect(transport.requests.map(\.httpMethod) == ["PUT", "POST", "POST"])
        #expect(transport.requests.map { $0.url?.path }
            == ["/api/v1/cardio/0192f3a4-1", "/api/v1/health/records", "/api/v1/events"])
        #expect(transport.bodies == ["{}", "[]", #"{"event": "treadmill.opened"}"#])
    }

    @Test func nothingIsSentToAnAddressThatIsNotAServerOrForAnIdThatChangesThePath() async {
        _ = await api.putCardio(config, sessionId: "../workouts", json: "{}")
        _ = await api.postHealthRecords(ServerConfig(url: "file:///tmp", token: "t"), json: "{}")
        #expect(transport.requests.isEmpty)
    }

    @Test func theTokenIsNeverPrinted() {
        var dumped = ""
        dump(config, to: &dumped)
        for text in ["\(config)", String(reflecting: config), dumped] {
            #expect(!text.contains("lt_secret"))
        }
    }

    @Test func theSettingsAreKeptInAFile() throws {
        let folder = temporaryFolder()
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = ServerSettingsStore(folder: folder)
        #expect(store.config == nil)
        try store.save(url: "http://server", token: " lt_x\n")
        #expect(ServerSettingsStore(folder: folder).config == ServerConfig(url: "http://server", token: "lt_x"))
        store.clear()
        #expect(store.config == nil)
    }

    @Test func theServerWinsAndRemovingItGoesBackToThePhone() throws {
        let folder = temporaryFolder()
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = ServerSettingsStore(folder: folder, hasPage: true)
        #expect(store.page == nil && !store.phoneOnly)
        try store.choosePhoneOnly()
        #expect(store.page == ServerConfig(url: "lifttracker-app://local", token: ""))
        // Nothing is uploaded to it.
        #expect(store.config == nil)
        try store.save(url: "http://server", token: "lt_x")
        #expect(store.page == store.config && store.phoneOnly)
        store.clear()
        #expect(ServerSettingsStore(folder: folder, hasPage: true).page?.url == PhonePage.url)
    }

    @Test func whatWasMovedBelongsToOneConnection() throws {
        let folder = temporaryFolder()
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = ServerSettingsStore(folder: folder, hasPage: true)
        try store.save(url: "http://server", token: "lt_x")
        try store.markPhoneMoved()
        #expect(!store.phoneMoved, "nobody said yes")
        try store.answerPhone(true)
        try store.answerPhone(false)
        try store.markPhoneMoved()
        try store.save(url: "http://server", token: "lt_x")
        #expect(store.phoneAsked && store.phoneMoved)
        try store.save(url: "http://other", token: "lt_x")
        #expect(!store.phoneAsked && !store.phoneMoved)
    }

    @Test func leavingAServerShowsThePhoneAndKeepsWhatItLeft() throws {
        let folder = temporaryFolder()
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = ServerSettingsStore(folder: folder, hasPage: true)
        try store.save(url: "http://server", token: "lt_x")
        try store.keepUnsent(2)
        try store.leaveForPhone()
        #expect(store.config == nil && store.page?.url == PhonePage.url && store.unsent == 0)
        // Another server before the page inside the app read it.
        try store.save(url: "http://other", token: "lt_y")
        store.clear()
        #expect(ServerSettingsStore(folder: folder, hasPage: true).handReady)
        try store.dropHand()
        #expect(!store.handReady && store.config == nil)
    }

    @Test func withoutThePageOnlyAServerCanBeChosen() throws {
        let folder = temporaryFolder()
        defer { try? FileManager.default.removeItem(at: folder) }
        try ServerSettingsStore(folder: folder, hasPage: true).choosePhoneOnly()
        let store = ServerSettingsStore(folder: folder)
        #expect(!store.phoneOnly && store.page == nil)
    }

    @Test func sha256() {
        #expect(Sha256.hex("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
        #expect(Sha256.hex(String(repeating: "a", count: 64))
            == "ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb")
    }
}
