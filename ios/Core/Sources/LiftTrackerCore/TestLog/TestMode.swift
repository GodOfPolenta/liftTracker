// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The switch of the test mode. `log` is nil while it is off: who writes checks only that.
public final class TestMode: @unchecked Sendable {
    public let folder: URL
    private let remember: (Bool) -> Void
    private let open: (URL) -> TestLog
    private let lock = NSLock()
    private var on: Bool
    private var current: TestLog?

    /// `open` gives a log with its first line written.
    public init(
        folder: URL,
        initiallyOn: Bool,
        remember: @escaping (Bool) -> Void,
        open: @escaping (URL) -> TestLog
    ) {
        self.folder = folder
        self.remember = remember
        self.open = open
        on = initiallyOn
        current = initiallyOn ? open(folder) : nil
    }

    public var enabled: Bool { locked { on } }

    public var log: TestLog? { locked { current } }

    public func setEnabled(_ value: Bool) {
        locked {
            if value == on { return }
            remember(value)
            on = value
            if value {
                current = open(folder)
            } else {
                current?.close()
                current = nil
            }
        }
    }

    public func files() -> [URL] {
        log?.flush()
        return TestLog.files(folder)
    }

    /// Removes the files; waits for the disk.
    public func delete() {
        if let log { log.delete() } else { TestLog.delete(folder) }
    }

    /// Takes over an event file of the watch, also with the switch off.
    public func importWatchFile(_ file: URL) {
        if let log { log.importWatchFile(file) } else { TestLog.importWatch(file, into: folder) }
    }

    private func locked<T>(_ body: () -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return body()
    }
}
