// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A running rest, as the page reports it (docs/app-host.md).
public struct Rest: Equatable, Sendable {
    public let endEpochMs: Int64
    public let title: String
    public let text: String
    /// When the rest began, for the part of it that is left; before `endEpochMs`.
    public let startEpochMs: Int64

    public init(endEpochMs: Int64, title: String, text: String, startEpochMs: Int64) {
        self.endEpochMs = endEpochMs
        self.title = title
        self.text = text
        self.startEpochMs = startEpochMs
    }
}

/// What the phone does about a rest.
public protocol RestSink: AnyObject {
    /// Shows the countdown and schedules the end signal.
    func show(_ rest: Rest)

    /// Removes every rest notification and the pending end signal.
    func cancel()
}

/// Turns the page's `restSince` / `restStart` / `restStop` calls into what to show.
public final class RestController {
    private let sink: RestSink
    private let now: () -> Int64
    /// What `restSince` said, for the next `start` only.
    private var since: Double?

    public init(sink: RestSink, now: @escaping () -> Int64) {
        self.sink = sink
        self.now = now
    }

    public func since(startEpochMs: Double) { since = startEpochMs }

    /// Replaces the previous rest. A rest that has already ended is not shown and gives no signal.
    public func start(endEpochMs: Double, title: String, text: String) {
        let told = since
        since = nil
        sink.cancel()
        // The upper bound keeps the conversion to an integer safe.
        guard endEpochMs.isFinite, endEpochMs < 9e18, endEpochMs > 0 else { return }
        let end = Int64(endEpochMs)
        let present = now()
        guard end > present else { return }
        // A missing or impossible start, and one in the future, mean that the rest begins now.
        var start = present
        if let told, told.isFinite, told > 0, told < endEpochMs { start = min(Int64(told), present) }
        sink.show(Rest(endEpochMs: end, title: title, text: text, startEpochMs: start))
    }

    public func stop() {
        since = nil
        sink.cancel()
    }
}
