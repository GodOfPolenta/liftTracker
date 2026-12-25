// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

private final class FakeSource: HealthSource, @unchecked Sendable {
    var available = true
    var kinds = ["HKQuantityTypeIdentifierStepCount"]
    /// Answers in turn; after them, nothing new.
    var answers: [Result<HealthPage, HealthSourceError>] = []
    var asked: [(type: String, anchor: String?, since: Date)] = []

    func isAvailable() async -> Bool { available }

    func types() async -> [String] { kinds }

    func page(type: String, anchor: String?, since: Date) async throws -> HealthPage {
        asked.append((type, anchor, since))
        return answers.isEmpty ? HealthPage(anchor: anchor ?? "empty") : try answers.removeFirst().get()
    }
}

private final class MemoryStore: HealthStateStore, @unchecked Sendable {
    var state = HealthSyncState()

    func load() -> HealthSyncState { state }

    func save(_ state: HealthSyncState) { self.state = state }
}

private final class World: @unchecked Sendable {
    var config: ServerConfig? = ServerConfig(url: "http://server", token: "lt_test")
    var time = Date(timeIntervalSince1970: 1_797_933_600)
}

struct HealthSyncTests {
    private let steps = "HKQuantityTypeIdentifierStepCount"
    private let source = FakeSource()
    private let store = MemoryStore()
    private let transport = FakeTransport()
    private let world = World()
    private let sync: HealthSync

    init() {
        let world = world
        sync = HealthSync(
            source: source, store: store, server: { world.config },
            api: ApiClient(transport: transport), now: { world.time })
    }

    private var savedAnchor: String? { store.state.anchors[steps]?.anchor }

    private func first(_ anchor: String = "one") -> Result<HealthPage, HealthSourceError> {
        .success(HealthPage(
            samples: [HealthSample(
                id: "a", start: world.time, end: world.time, utcOffsetSeconds: 0, source: nil, value: .quantity(5))],
            anchor: anchor))
    }

    private func gone(_ id: String, _ anchor: String) -> Result<HealthPage, HealthSourceError> {
        .success(HealthPage(deletedIds: [id], anchor: anchor))
    }

    @Test func theFirstRunReads30DaysAndSavesTheAnchorAfterTheUpload() async {
        source.answers = [first()]
        await sync.sync()
        #expect(source.asked[0].since == world.time - 30 * 86_400)
        #expect(source.asked[0].anchor == nil)
        #expect(savedAnchor == "one")
        #expect(await sync.status().lastSent == 1)
    }

    @Test func laterRunsSendTheChanges() async {
        source.answers = [first(), gone("gone", "next")]
        await sync.sync()
        let since = source.asked[0].since
        world.time += 86_400
        await sync.sync()
        #expect(source.asked[1].anchor == "one")
        #expect(source.asked[1].since == since)
        #expect(savedAnchor == "next")
        #expect(transport.bodies.last == #"{"records":[],"deleted_ids":["gone"]}"#)
    }

    @Test func aFailedUploadKeepsTheAnchor() async {
        source.answers = [first(), gone("gone", "next")]
        await sync.sync()
        transport.code = 500
        await sync.sync()
        #expect(savedAnchor == "one")
        #expect(await sync.status().error == .server)
    }

    @Test func aFailedFirstRunSavesNoAnchor() async {
        source.answers = [first()]
        transport.code = nil
        await sync.sync()
        #expect(savedAnchor == nil)
        #expect(await sync.status().error == .unreachable)
    }

    @Test func aRefusedTokenAndAConflictAreTold() async {
        for (code, error) in [(401, HealthError.unauthorized), (409, .rejected), (400, .rejected)] {
            source.answers = [first()]
            transport.code = code
            await sync.sync()
            #expect(await sync.status().error == error)
        }
    }

    @Test func anInvalidAnchorOrAnotherServerReadEverythingAgain() async {
        source.answers = [first(), .failure(.anchorInvalid), first("two"), first("three")]
        await sync.sync()
        await sync.sync()
        #expect(source.asked.map(\.anchor) == [nil, "one", nil])
        #expect(savedAnchor == "two")
        world.config = ServerConfig(url: "http://other", token: "lt_test")
        await sync.sync()
        #expect(source.asked.last?.anchor == nil)
        #expect(savedAnchor == "three")
    }

    @Test func aTypeAllowedLaterIsReadFromTheStart() async {
        let mass = "HKQuantityTypeIdentifierBodyMass"
        source.kinds = [steps, mass]
        source.answers = [first()]
        await sync.sync()
        // Nothing came for the second type: it may be refused, so no anchor is kept.
        #expect(store.state.anchors[mass] == nil)
        await sync.sync()
        #expect(source.asked.last?.type == mass)
        #expect(source.asked.last?.anchor == nil)
    }

    @Test func resetReadsEverythingAgain() async {
        source.answers = [first()]
        await sync.sync()
        await sync.reset()
        await sync.sync()
        #expect(source.asked.last?.anchor == nil)
    }

    @Test func allPagesAreRead() async {
        source.answers = [
            .success(HealthPage(samples: try! first().get().samples, anchor: "p1", hasMore: true)),
            gone("x", "p2"),
        ]
        await sync.sync()
        #expect(source.asked.map(\.anchor) == [nil, "p1"])
        #expect(savedAnchor == "p2")
        #expect(transport.requests.count == 2)
    }

    @Test func nothingHappensWithoutAServerTheHealthStoreOrTypes() async {
        world.config = nil
        await sync.sync()
        world.config = ServerConfig(url: "http://server", token: "lt_test")
        source.available = false
        await sync.sync()
        source.available = true
        source.kinds = []
        await sync.sync()
        #expect(transport.requests.isEmpty)
        #expect(source.asked.isEmpty)
        #expect(store.state.lastAttemptAt == 0)
    }

    @Test func automaticSyncsAreSixHoursApart() async {
        source.answers = [first(), gone("x", "next")]
        await sync.syncIfDue()
        world.time += 5 * 3600
        await sync.syncIfDue()
        #expect(transport.requests.count == 1)
        world.time += 3600
        await sync.syncIfDue()
        #expect(transport.requests.count == 2)
        // The clock moved back.
        world.time -= 86_400
        await sync.syncIfDue()
        #expect(source.asked.count == 3)
    }

    @Test func aSleepSessionIsSentAgainWhenItGrowsAndRemovedWhenItsSamplesAre() async {
        source.kinds = [HealthKitMapping.sleepIdentifier]
        func page(_ id: String, _ minutes: Double, deleted: [String] = [], _ anchor: String)
            -> Result<HealthPage, HealthSourceError> {
            let start = world.time + minutes * 60
            return .success(HealthPage(
                samples: id.isEmpty ? [] : [HealthSample(
                    id: id, start: start, end: start + 1800, utcOffsetSeconds: 0, source: "w", value: .sleep(3))],
                deletedIds: deleted, anchor: anchor))
        }
        source.answers = [page("b", 30, "1"), page("c", 60, "2"), page("a", 0, "3"),
                          page("", 0, deleted: ["a", "b", "c"], "4")]
        await sync.sync()
        #expect(transport.bodies[0].contains(#""id":"sleep.b""#))
        await sync.sync()
        #expect(transport.bodies[1].contains(#""id":"sleep.b""#))
        await sync.sync()
        #expect(transport.bodies[2].contains(#""id":"sleep.a""#))
        #expect(transport.bodies[2].contains(#""deleted_ids":["sleep.b"]"#))
        await sync.sync()
        #expect(transport.bodies[3] == #"{"records":[],"deleted_ids":["sleep.a"]}"#)
        #expect(store.state.sleep.isEmpty)
    }

    @Test func theStateIsKeptInAFile() {
        let folder = temporaryFolder()
        defer { try? FileManager.default.removeItem(at: folder) }
        let files = FileHealthStateStore(folder: folder)
        var state = HealthSyncState()
        state.anchors["t"] = HealthAnchor(anchor: "x", since: world.time)
        state.error = .server
        files.save(state)
        #expect(files.load() == state)
    }
}
