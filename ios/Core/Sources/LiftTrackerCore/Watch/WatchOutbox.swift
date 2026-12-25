// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The kinds of message the watch sends, the most urgent first.
public enum Outgoing: Int, CaseIterable, Sendable { case events, heart, live }

/// What still has to be sent, one message after the other (`docs/watch-protocol.md`): a message begun is
/// always finished, of each kind only the latest waits, and the more urgent kind goes first. Whole messages
/// here: WatchConnectivity has no frames. Not thread safe.
public struct WatchOutbox {
    private var waiting: [Outgoing: String] = [:]
    private var begun: (kind: Outgoing, message: String)?

    public init() {}

    public mutating func put(_ kind: Outgoing, _ message: String) { waiting[kind] = message }

    /// The message to send now, the same until `sent`; nil when there is nothing.
    public mutating func next() -> (kind: Outgoing, message: String)? {
        if begun == nil, let kind = Outgoing.allCases.first(where: { waiting[$0] != nil }),
           let message = waiting.removeValue(forKey: kind) {
            begun = (kind, message)
        }
        return begun
    }

    public mutating func sent() { begun = nil }

    public mutating func clear() {
        waiting.removeAll()
        begun = nil
    }
}
