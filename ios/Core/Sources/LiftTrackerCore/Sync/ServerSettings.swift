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

/// Private files of the app: written whole, readable after the first unlock, not in backups.
enum PrivateFile {
    static func write(_ data: Data, to url: URL) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        var options: Data.WritingOptions = [.atomic]
        #if os(iOS) || os(watchOS)
        options.insert(.completeFileProtectionUntilFirstUserAuthentication)
        #endif
        try data.write(to: url, options: options)
        #if canImport(Darwin)
        var file = url
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? file.setResourceValues(values)
        #else
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path)
        #endif
    }
}

/// The server settings, in a JSON file of a folder of the app.
public final class ServerSettingsStore: @unchecked Sendable {
    private let file: URL
    private let lock = NSLock()

    public init(folder: URL) {
        file = folder.appendingPathComponent("server.json")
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
        let config = ServerConfig(url: url, token: token.trimmingCharacters(in: .whitespacesAndNewlines))
        let data = try JSONEncoder().encode(config)
        lock.lock()
        defer { lock.unlock() }
        try PrivateFile.write(data, to: file)
    }

    public func clear() {
        lock.lock()
        defer { lock.unlock() }
        try? FileManager.default.removeItem(at: file)
    }
}
