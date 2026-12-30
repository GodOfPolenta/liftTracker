// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// zlib on the devices (`NSData`), identity in the tests.
public protocol Compressing {
    func compress(_ data: Data) throws -> Data
    func decompress(_ data: Data) throws -> Data
}

public enum WatchPayloadError: Error, Equatable {
    /// Over 512 KiB uncompressed or 64 KiB compressed.
    case tooLarge
}

/// The dictionaries WatchConnectivity carries (`docs/ios.md`).
public enum WatchPayload {
    public static let snapshotKey = "snapshot"
    public static let versionKey = "v"
    public static let routinesKey = "routines"
    public static let eventsKey = "events"
    public static let heartKey = "heart"
    public static let liveKey = "live"

    /// Above this many bytes of data a payload is not to be sent as an interactive message.
    public static let maxInteractiveBytes = 60 * 1_000

    public struct Encoded {
        public let dictionary: [String: Any]
        /// The bytes of its messages, compressed.
        public let bytes: Int

        /// False: too large for an interactive message; only the application context carries it.
        public var fitsInteractive: Bool { bytes <= WatchPayload.maxInteractiveBytes }
    }

    /// What the watch sent; a message that is absent or broken is nil.
    public struct FromWatch: Equatable, Sendable {
        public var events: String?
        public var heart: String?
        public var live: String?
    }

    /// Phone → watch.
    public static func snapshot(_ json: String, version: Int64, using compressor: Compressing) throws -> Encoded {
        let data = try pack(json, compressor)
        return Encoded(dictionary: [snapshotKey: data, versionKey: version], bytes: data.count)
    }

    /// Phone → watch: the routines ready to start.
    public static func routines(_ json: String, using compressor: Compressing) throws -> Encoded {
        let data = try pack(json, compressor)
        return Encoded(dictionary: [routinesKey: data], bytes: data.count)
    }

    public static func decodeRoutines(_ dictionary: [String: Any], using compressor: Compressing) -> String? {
        unpack(dictionary[routinesKey], compressor)
    }

    /// Watch → phone: the events and heart messages, nil when there is none.
    public static func messages(events: String?, heart: String?, using compressor: Compressing) throws -> Encoded {
        var dictionary: [String: Any] = [:]
        var bytes = 0
        for (key, message) in [(eventsKey, events), (heartKey, heart)] {
            guard let message else { continue }
            let data = try pack(message, compressor)
            dictionary[key] = data
            bytes += data.count
        }
        return Encoded(dictionary: dictionary, bytes: bytes)
    }

    /// Watch → phone: the live value, small enough to go as text.
    public static func live(_ message: String) -> Encoded {
        Encoded(dictionary: [liveKey: message], bytes: message.utf8.count)
    }

    public static func decodeSnapshot(_ dictionary: [String: Any], using compressor: Compressing)
        -> (json: String, version: Int64)? {
        guard let json = unpack(dictionary[snapshotKey], compressor), let value = dictionary[versionKey] else {
            return nil
        }
        let version = (value as? Int64) ?? (value as? Int).map(Int64.init) ?? (value as? NSNumber)?.int64Value
        return version.map { (json, $0) }
    }

    public static func decodeMessages(_ dictionary: [String: Any], using compressor: Compressing) -> FromWatch {
        FromWatch(
            events: unpack(dictionary[eventsKey], compressor),
            heart: unpack(dictionary[heartKey], compressor),
            live: dictionary[liveKey] as? String
        )
    }

    private static func pack(_ message: String, _ compressor: Compressing) throws -> Data {
        guard message.utf8.count <= WatchProtocol.maxMessageBytes else { throw WatchPayloadError.tooLarge }
        let data = try compressor.compress(Data(message.utf8))
        guard data.count <= WatchProtocol.maxCompressedBytes else { throw WatchPayloadError.tooLarge }
        return data
    }

    private static func unpack(_ value: Any?, _ compressor: Compressing) -> String? {
        guard let data = value as? Data, data.count <= WatchProtocol.maxCompressedBytes,
              let plain = try? compressor.decompress(data), plain.count <= WatchProtocol.maxMessageBytes
        else { return nil }
        return String(data: plain, encoding: .utf8)
    }
}
