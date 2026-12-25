// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

@MainActor
private final class FakeApi: CardioUploading {
    var code: Int? = 200
    var rejected: String?
    var ids: [String] = []

    func putCardio(id: String, json: String, completion: @escaping @MainActor (Int?) -> Void) {
        ids.append(id)
        completion(id == rejected ? 400 : code)
    }
}

@MainActor
private final class Server {
    var api: FakeApi? = FakeApi()
}

@MainActor
struct CardioSyncTests {
    private let server = Server()
    private let api: FakeApi
    private let store = CardioFileStore(folder: temporaryFolder())
    private let sync: CardioSync

    init() {
        api = server.api ?? FakeApi()
        sync = CardioSync(store: store, server: { [server] in server.api })
    }

    private func saved(_ id: String, _ hour: Int64) throws {
        let at = trainingStartMs + (hour - 10) * 3_600_000
        let session = CardioSession(
            id: id, name: "Treadmill", startedAtMs: at, endedAtMs: at, timeZone: "UTC", machine: nil,
            summary: CardioSummary(durationS: 0), samples: [], updatedAtMs: at
        )
        try store.writeDraft(id, CardioJson.encode(session))
        try store.save(id)
        sync.refresh()
    }

    private func uploaded() -> [String: Bool] {
        Dictionary(uniqueKeysWithValues: sync.list.sessions.map { ($0.header.id, $0.uploaded) })
    }

    @Test func savedSessionsAreSentOnceOldestFirst() throws {
        try saved("b", 11)
        try saved("a", 10)
        sync.syncPending()
        sync.syncPending()
        #expect(api.ids == ["a", "b"])
        #expect(uploaded() == ["b": true, "a": true])
        #expect(sync.list.error == nil)
    }

    @Test func withoutAServerTheyStayLocal() throws {
        server.api = nil
        try saved("a", 10)
        sync.syncPending()
        #expect(api.ids.isEmpty)
        #expect(uploaded() == ["a": false])
    }

    @Test func anUnreachableServerKeepsThemWaitingUntilTheNextTry() throws {
        try saved("a", 10)
        try saved("b", 11)
        api.code = nil
        sync.syncPending()
        #expect(api.ids == ["a"])
        #expect(sync.list.error == .unreachable)
        api.code = 200
        sync.syncPending()
        #expect(uploaded() == ["b": true, "a": true])
        #expect(sync.list.error == nil)
    }

    @Test func aRejectedSessionDoesNotStopTheOthers() throws {
        try saved("a", 10)
        try saved("b", 11)
        api.rejected = "a"
        sync.syncPending()
        #expect(uploaded() == ["b": true, "a": false])
        #expect(sync.list.error == .rejected)
    }

    @Test func aNewerCopyOnTheServerCountsAsUploaded() throws {
        try saved("a", 10)
        api.code = 409
        sync.syncPending()
        #expect(uploaded() == ["a": true])
    }

    @Test func draftsAreNotSentAndDeletingIsLocal() throws {
        try saved("a", 10)
        let json = try #require(store.json("a")).replacingOccurrences(of: #""id":"a""#, with: #""id":"d""#)
        try store.writeDraft("d", json)
        sync.delete("a")
        sync.syncPending()
        #expect(api.ids.isEmpty)
        #expect(uploaded().isEmpty)
        #expect(store.draft()?.id == "d")
    }
}
