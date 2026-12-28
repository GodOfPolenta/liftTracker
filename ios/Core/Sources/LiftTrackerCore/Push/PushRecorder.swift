// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The meter between the queue of the accelerometer and the main actor. Call it from any thread.
public final class PushRecorder: @unchecked Sendable {
    /// Core Motion gives multiples of it.
    public static let standardGravity = 9.80665

    private let lock = NSLock()
    private var meter = PushMeter()
    private var on = false
    private var samples = 0

    public init() {}

    public func start() {
        locked {
            on = true
            samples = 0
        }
    }

    /// Samples still queued after this are ignored.
    public func stop() {
        locked {
            on = false
            meter.clear()
        }
    }

    public func clear() { locked { meter.clear() } }

    /// Acceleration with gravity in g, as Core Motion gives it; `ns` on a clock that goes on during sleep.
    public func add(ns: Int64, x: Double, y: Double, z: Double) {
        locked {
            guard on else { return }
            samples += 1
            let g = Self.standardGravity
            meter.add(tS: Double(ns) / 1e9, x: x * g, y: y * g, z: z * g)
        }
    }

    /// `nowMs` (Unix time) and `nowNs` (clock of the samples) are the same moment.
    public func pushes(reps: Int, nowMs: Int64, nowNs: Int64) -> [WatchPush] {
        let copy = locked { meter }
        let zeroMs = nowMs - nowNs / 1_000_000
        return copy.pushes(reps: reps).map {
            WatchPush(startMs: zeroMs + Int64($0.startS * 1_000), durationS: $0.durationS, strokeM: $0.strokeM)
        }
    }

    /// The samples since the last call.
    public func takeSamples() -> Int {
        locked {
            defer { samples = 0 }
            return samples
        }
    }

    private func locked<T>(_ body: () -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return body()
    }
}
