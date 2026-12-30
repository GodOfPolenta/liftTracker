// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

// What the phone does with the messages it carries: it does not interpret them beyond this.

/// Whether the page's snapshot is small enough to be taken.
public func fitsWatch(_ snapshot: String) -> Bool {
    snapshot.utf8.count <= WatchProtocol.maxMessageBytes
}

/// The id of the workout in progress in `snapshot`; `.some(nil)` without one, nil when it is not a snapshot.
private func workoutIn(_ snapshot: String) -> String?? {
    guard let root = try? WatchJSON.parse(snapshot)?.fields(), let workout = root["workout"] else { return nil }
    if case .null = workout { return .some(nil) }
    let id = try? workout.fields().text("id")
    return .some(id ?? "")
}

/// Whether a workout is in progress in `snapshot`; nil when it is not a snapshot at all.
public func workoutRunning(_ snapshot: String) -> Bool? {
    workoutIn(snapshot).map { $0 != nil }
}

/// The id of the workout in progress, or nil.
func runningWorkoutId(_ snapshot: String) -> String? {
    workoutIn(snapshot) ?? nil
}

/// Whether the workout in progress was started on the watch: the watch app is open then, or was.
func begunOnWatch(_ snapshot: String) -> Bool {
    guard let workout = try? WatchJSON.parse(snapshot)?.fields().value("workout")?.fields() else { return false }
    return workout.value("begun_on") != nil
}

/// `snapshot` with no workout, the rest as it is; nil when it is not a snapshot.
func withoutWorkout(_ snapshot: String) -> String? {
    guard case var .object(fields) = WatchJSON.parse(snapshot),
          let index = fields.firstIndex(where: { $0.0 == "workout" }) else { return nil }
    fields[index].1 = .null
    return WatchJSON.object(fields).text
}

/// The script that hands an events or heart message to the page, with the message escaped as a string literal.
/// Its value is true when the page took it.
public func eventsScript(_ message: String) -> String {
    var literal = ""
    WatchJSON.quote(message, &literal)
    // Legal in JSON, but line ends in older JavaScript.
    literal = literal
        .replacingOccurrences(of: "\u{2028}", with: "\\u2028")
        .replacingOccurrences(of: "\u{2029}", with: "\\u2029")
    return "window.LiftTrackerWatch ? (window.LiftTrackerWatch.receive(\(literal)), true) : false"
}
