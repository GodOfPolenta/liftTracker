// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A saved session on this phone.
public struct LocalCardio: Equatable, Sendable {
    public let header: CardioHeader
    public let uploaded: Bool
}

/// The sessions on this phone. A finished one is first a draft, which the user saves or discards.
/// While one is recorded a crash draft holds what there is, in case the app does not live to the end.
public protocol CardioStoring: AnyObject {
    func writeDraft(_ id: String, _ json: String) throws
    /// The oldest session still waiting for the user's choice.
    func draft() -> CardioHeader?
    func save(_ id: String) throws
    func discard(_ id: String)

    func writeCrashDraft(_ id: String, _ json: String) throws
    func removeCrashDraft(_ id: String)
    /// At the start of the app: what a closed app left behind becomes a draft to save or discard.
    func recoverCrashDrafts()

    /// Saved sessions, newest first.
    func sessions() -> [LocalCardio]
    func json(_ id: String) -> String?
    func markUploaded(_ id: String)
    func delete(_ id: String)
}

/// One JSON file per session in `folder`, drafts in `drafts` and crash drafts in `crash`; a
/// `.uploaded` file beside a saved one marks that the server has it. Files are written aside and
/// renamed, so that a session is never read half written.
public final class CardioFileStore: CardioStoring {
    private let folder: URL
    private let drafts: URL
    private let crash: URL
    private let files = FileManager.default

    public init(folder: URL) {
        self.folder = folder
        drafts = folder.appendingPathComponent("drafts", isDirectory: true)
        crash = folder.appendingPathComponent("crash", isDirectory: true)
    }

    public func writeDraft(_ id: String, _ json: String) throws { try write(json, id, to: drafts) }

    public func draft() -> CardioHeader? { read(drafts).min { $0.startedAtMs < $1.startedAtMs } }

    public func save(_ id: String) throws { try move(file(drafts, id), to: file(folder, id)) }

    public func discard(_ id: String) { remove(file(drafts, id)) }

    public func writeCrashDraft(_ id: String, _ json: String) throws { try write(json, id, to: crash) }

    public func removeCrashDraft(_ id: String) { remove(file(crash, id)) }

    public func recoverCrashDrafts() {
        for url in jsonFiles(crash) {
            let id = url.deletingPathExtension().lastPathComponent
            // The session already ended normally: that document is the complete one.
            if exists(file(drafts, id)) || exists(file(folder, id)) {
                remove(url)
            } else {
                try? files.createDirectory(at: drafts, withIntermediateDirectories: true)
                try? move(url, to: file(drafts, id))
            }
        }
    }

    public func sessions() -> [LocalCardio] {
        read(folder)
            .sorted { $0.startedAtMs > $1.startedAtMs }
            .map { LocalCardio(header: $0, uploaded: exists(marker($0.id))) }
    }

    public func json(_ id: String) -> String? { try? String(contentsOf: file(folder, id), encoding: .utf8) }

    public func markUploaded(_ id: String) {
        if exists(file(folder, id)) { try? Data().write(to: marker(id)) }
    }

    public func delete(_ id: String) {
        remove(file(folder, id))
        remove(marker(id))
    }

    private func file(_ directory: URL, _ id: String) -> URL { directory.appendingPathComponent("\(id).json") }

    private func marker(_ id: String) -> URL { folder.appendingPathComponent("\(id).uploaded") }

    private func exists(_ url: URL) -> Bool { files.fileExists(atPath: url.path) }

    private func remove(_ url: URL) { try? files.removeItem(at: url) }

    private func write(_ json: String, _ id: String, to directory: URL) throws {
        try files.createDirectory(at: directory, withIntermediateDirectories: true)
        try Data(json.utf8).write(to: file(directory, id), options: .atomic)
    }

    private func move(_ from: URL, to: URL) throws {
        if exists(from) && exists(to) { try files.removeItem(at: to) }
        try files.moveItem(at: from, to: to)
    }

    private func jsonFiles(_ directory: URL) -> [URL] {
        let all = (try? files.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? []
        return all.filter { $0.pathExtension == "json" }
    }

    /// An unreadable file is left where it is and not listed.
    private func read(_ directory: URL) -> [CardioHeader] {
        jsonFiles(directory).compactMap { url in
            (try? String(contentsOf: url, encoding: .utf8)).flatMap { try? CardioJson.header($0) }
        }
    }
}
