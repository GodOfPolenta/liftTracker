// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A running rest, as the page reports it (docs/app-host.md).
public struct Rest: Equatable, Sendable {
    public let endEpochMs: Int64
    public let title: String
    public let text: String

    public init(endEpochMs: Int64, title: String, text: String) {
        self.endEpochMs = endEpochMs
        self.title = title
        self.text = text
    }
}

/// What the phone does about a rest.
public protocol RestSink: AnyObject {
    /// Schedules the end signal.
    func show(_ rest: Rest)

    /// Removes every rest notification and the pending end signal.
    func cancel()
}

/// Turns the page's `restStart` / `restStop` calls into what to show.
public final class RestController {
    private let sink: RestSink
    private let now: () -> Int64

    public init(sink: RestSink, now: @escaping () -> Int64) {
        self.sink = sink
        self.now = now
    }

    /// Replaces the previous rest. A rest that has already ended is not shown and gives no signal.
    public func start(endEpochMs: Double, title: String, text: String) {
        sink.cancel()
        // The upper bound keeps the conversion to an integer safe.
        guard endEpochMs.isFinite, endEpochMs < 9e18, endEpochMs > 0 else { return }
        let end = Int64(endEpochMs)
        if end > now() { sink.show(Rest(endEpochMs: end, title: title, text: text)) }
    }

    public func stop() { sink.cancel() }
}
