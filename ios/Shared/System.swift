// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import LiftTrackerCore

/// The real time of the state machines.
@MainActor
final class SystemScheduler: LiftTrackerCore.Scheduler {
    /// `CLOCK_MONOTONIC` goes on while an Apple device sleeps, unlike `systemUptime`.
    var elapsedMs: Int64 { Int64(clock_gettime_nsec_np(CLOCK_MONOTONIC) / 1_000_000) }

    var nowMs: Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

    func after(_ delayMs: Int64, _ action: @escaping @MainActor () -> Void) -> LiftTrackerCore.Cancellable {
        let planned = PlannedAction(action)
        // Wall time, so that a delay also passes while the device sleeps.
        DispatchQueue.main.asyncAfter(wallDeadline: .now() + .milliseconds(Int(max(0, delayMs)))) {
            MainActor.assumeIsolated { planned.run() }
        }
        return planned
    }
}

@MainActor
private final class PlannedAction: LiftTrackerCore.Cancellable {
    private var action: (@MainActor () -> Void)?

    init(_ action: @escaping @MainActor () -> Void) { self.action = action }

    func run() {
        let action = action
        self.action = nil
        action?()
    }

    func cancel() { action = nil }
}

/// Settings kept by the system.
final class DefaultsKeyValues: KeyValues {
    private let defaults: UserDefaults
    private let prefix: String

    init(prefix: String, defaults: UserDefaults = .standard) {
        self.prefix = prefix
        self.defaults = defaults
    }

    func string(_ key: String) -> String? { defaults.string(forKey: prefix + key) }

    func set(_ key: String, _ value: String?) { defaults.set(value, forKey: prefix + key) }
}

/// zlib, for the messages between phone and watch (docs/ios.md).
struct Zlib: Compressing {
    func compress(_ data: Data) throws -> Data { try (data as NSData).compressed(using: .zlib) as Data }

    func decompress(_ data: Data) throws -> Data { try (data as NSData).decompressed(using: .zlib) as Data }
}
