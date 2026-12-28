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
        guard let data = try? Data(contentsOf: file),
              let config = try? JSONDecoder().decode(ServerConfig.self, from: data),
              !config.url.isEmpty, !config.token.isEmpty
        else { return nil }
        return config
    }

    public func save(url: String, token: String) throws {
        // The count belongs to the address: only the same origin keeps it.
        let count = WebOrigin.same(config?.url, url) ? unsent : 0
        let config = ServerConfig(url: url, token: token.trimmingCharacters(in: .whitespacesAndNewlines))
        let data = try JSONEncoder().encode(config)
        lock.lock()
        defer { lock.unlock() }
        try PrivateFile.write(data, to: file)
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
        try? FileManager.default.removeItem(at: file)
        try? FileManager.default.removeItem(at: unsentFile)
    }
}
