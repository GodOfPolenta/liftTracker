// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Server address and token of this installation. The token is never logged or exported.
public struct ServerConfig: Codable, Equatable, Sendable, CustomStringConvertible,
    CustomDebugStringConvertible, CustomReflectable {
    public let url: String
    public let token: String

    public init(url: String, token: String) {
        self.url = url
        self.token = token
    }

    // The default text would print the token.
    public var description: String { "ServerConfig(url=\(url), token=***)" }
    public var debugDescription: String { description }
    public var customMirror: Mirror { Mirror(self, children: ["url": url]) }
}

/// Private files of the app: written whole, readable after the first unlock, not in backups unless asked.
enum PrivateFile {
    static func write(_ data: Data, to url: URL, inBackups: Bool = false) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        var options: Data.WritingOptions = [.atomic]
        #if os(iOS) || os(watchOS)
        options.insert(.completeFileProtectionUntilFirstUserAuthentication)
        #endif
        try data.write(to: url, options: options)
        #if canImport(Darwin)
        var file = url
        var values = URLResourceValues()
        values.isExcludedFromBackup = !inBackups
        try? file.setResourceValues(values)
        #else
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path)
        #endif
    }
}

/// What is in the settings file. The address and the token are empty when only `hand` is left. All in one file, so that a
/// server is left in one step.
private struct StoredServer: Codable {
    var url = ""
    var token = ""
    /// The question whether to upload the phone's data was answered on this connection.
    var asked: Bool?
    /// With a yes.
    var accepted: Bool?
    /// The data of the phone are all on this server.
    var moved: Bool?
    /// The server was left and the page inside the app has not yet stored what it was handed.
    var hand: Bool?
}

/// The server settings, in a JSON file of a folder of the app, and the choice "only this phone" (ADR 0029).
public final class ServerSettingsStore: @unchecked Sendable {
    /// False for an app built without the page: the phone page cannot be chosen.
    public let hasPage: Bool

    private let file: URL
    /// Its presence is the choice.
    private let phoneFile: URL
    private let unsentFile: URL
    private let lock = NSLock()

    public init(folder: URL, hasPage: Bool = false) {
        self.hasPage = hasPage
        file = folder.appendingPathComponent("server.json")
        phoneFile = folder.appendingPathComponent("phone-only.json")
        unsentFile = folder.appendingPathComponent("unsent.txt")
    }

    /// "Only this phone" was chosen; it stays while a server is connected, to come back to it.
    public var phoneOnly: Bool {
        hasPage && FileManager.default.fileExists(atPath: phoneFile.path)
    }

    public func choosePhoneOnly() throws {
        guard hasPage else { return }
        try PrivateFile.write(Data("{}".utf8), to: phoneFile, inBackups: true)
    }

    /// The page the web view shows: the server's, else the phone's if chosen, else none. The phone's has no token.
    /// Uploads look at `config`, never at this.
    public var page: ServerConfig? {
        config ?? (phoneOnly ? ServerConfig(url: PhonePage.url, token: "") : nil)
    }

    /// Nil while no server is configured.
    public var config: ServerConfig? {
        lock.lock()
        defer { lock.unlock() }
        let server = stored()
        guard !server.url.isEmpty, !server.token.isEmpty else { return nil }
        return ServerConfig(url: server.url, token: server.token)
    }

    /// Only with the lock.
    private func stored() -> StoredServer {
        guard let data = try? Data(contentsOf: file) else { return StoredServer() }
        return (try? JSONDecoder().decode(StoredServer.self, from: data)) ?? StoredServer()
    }

    /// Only with the lock.
    private func store(_ server: StoredServer) throws {
        try PrivateFile.write(try JSONEncoder().encode(server), to: file)
    }

    public func save(url: String, token: String) throws {
        // The count belongs to the address: only the same origin keeps it.
        let count = WebOrigin.same(config?.url, url) ? unsent : 0
        let token = token.trimmingCharacters(in: .whitespacesAndNewlines)
        lock.lock()
        defer { lock.unlock() }
        let before = stored()
        // What was asked and moved belongs to one connection.
        if before.url != url || before.token != token {
            try store(StoredServer(url: url, token: token, hand: before.hand))
        }
        try PrivateFile.write(Data(String(count).utf8), to: unsentFile)
    }

    /// Changes the server's page has not sent yet, as it last said (`unsent` of docs/app-host.md).
    public var unsent: Int {
        lock.lock()
        defer { lock.unlock() }
        guard let data = try? Data(contentsOf: unsentFile) else { return 0 }
        return Int(String(decoding: data, as: UTF8.self)) ?? 0
    }

    public func keepUnsent(_ count: Int) throws {
        guard config != nil else { return }
        lock.lock()
        defer { lock.unlock() }
        try PrivateFile.write(Data(String(count).utf8), to: unsentFile)
    }

    public func clear() {
        lock.lock()
        defer { lock.unlock() }
        if stored().hand == true, (try? store(StoredServer(hand: true))) != nil {
            // What an earlier server left is still to be read.
        } else {
            try? FileManager.default.removeItem(at: file)
        }
        try? FileManager.default.removeItem(at: unsentFile)
    }

    public var phoneAsked: Bool { read { $0.asked == true } }
    public var phoneMoved: Bool { read { $0.moved == true } }
    /// `leaveForPhone` went to the end: what was written for the page inside the app is to be read.
    public var handReady: Bool { read { $0.hand == true } }

    public func answerPhone(_ yes: Bool) throws {
        try change { server in
            guard !server.url.isEmpty else { return }
            server.asked = true
            // A later "not now" does not stop an upload already agreed to.
            if yes { server.accepted = true }
        }
    }

    /// `copyTaken`: believed only after a yes on this connection.
    public func markPhoneMoved() throws {
        try change { if $0.accepted == true { $0.moved = true } }
    }

    /// Leaving a server (docs/app-host.md): from here on the page inside the app is the one to show.
    public func leaveForPhone() throws {
        guard hasPage else { return }
        try choosePhoneOnly()
        try change { $0 = StoredServer(hand: true) }
        lock.lock()
        defer { lock.unlock() }
        try? FileManager.default.removeItem(at: unsentFile)
    }

    public func dropHand() throws {
        try change { $0.hand = nil }
    }

    private func read<Value>(_ value: (StoredServer) -> Value) -> Value {
        lock.lock()
        defer { lock.unlock() }
        return value(stored())
    }

    private func change(_ edit: (inout StoredServer) -> Void) throws {
        lock.lock()
        defer { lock.unlock() }
        var server = stored()
        edit(&server)
        try store(server)
    }
}
