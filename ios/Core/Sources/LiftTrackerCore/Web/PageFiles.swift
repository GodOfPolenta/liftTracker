// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// How a `saveFile` of the page ended (docs/app-host.md).
public enum SaveResult: String, Sendable {
    case saved
    /// The person chose no file.
    case closed
    /// The file is missing or incomplete.
    case failed

    /// Tells the page.
    public var script: String {
        "window.LiftTrackerFiles && window.LiftTrackerFiles.saved('\(rawValue)'); true"
    }
}

/// The name proposed to the system for a file of the page: no path, no hidden file, not endless.
public func safeFileName(_ name: String) -> String {
    let maxName = 100
    let maxExtension = 10
    var plain = String.UnicodeScalarView()
    for scalar in name.unicodeScalars {
        let forbidden = "/\\:*?\"<>|".unicodeScalars.contains(scalar) || scalar.properties.generalCategory == .control
        plain.append(forbidden ? "_" : scalar)
    }
    let clean = String(String(plain).trimmingCharacters(in: .whitespacesAndNewlines).drop { $0 == "." })
        .trimmingCharacters(in: .whitespacesAndNewlines)
    if clean.isEmpty { return "lifttracker.json" }
    if clean.count <= maxName { return clean }
    var suffix = ""
    if let dot = clean.lastIndex(of: "."), (2...maxExtension + 1).contains(clean[dot...].count) {
        suffix = String(clean[dot...])
    }
    return String(clean.prefix(maxName - suffix.count)) + suffix
}

/// A backup of the web app in one private file: the second copy of the data of the page inside the app (`copyKeep`,
/// `copyRead`), part of the phone's own backup, or what a server that is left hands to that page (`handRead`).
public final class PageCopy {
    private let file: URL
    private let inBackups: Bool

    public init(folder: URL) {
        file = folder.appendingPathComponent("page-copy.json")
        inBackups = true
    }

    public init(handIn folder: URL) {
        file = folder.appendingPathComponent("page-hand.json")
        inBackups = false
    }

    /// Puts `text` in place of the copy before: whole, or not at all. An empty text deletes the copy.
    public func keep(_ text: String) throws {
        if text.isEmpty {
            if FileManager.default.fileExists(atPath: file.path) { try FileManager.default.removeItem(at: file) }
        } else {
            try PrivateFile.write(Data(text.utf8), to: file, inBackups: inBackups)
        }
    }

    /// The text last kept, or "".
    public func read() -> String {
        guard let data = try? Data(contentsOf: file) else { return "" }
        return String(decoding: data, as: UTF8.self)
    }
}
