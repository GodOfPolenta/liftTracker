// SPDX-License-Identifier: AGPL-3.0-or-later

/// How long the rest takes to give way to the numbers, and of it what the rest takes to go.
public let restFadeMs: Int64 = 300
public let restOutMs: Int64 = 120

/// How long the numbers called back during a rest stay without a touch or the crown.
public let numbersStayMs: Int64 = 8_000

/// Whether the rest is shown with the icon and the values to do: while it runs, before a set with load, reps or a time to
/// hold whose values are all known, until the numbers are asked for (`numbersSetId`). A cardio set has its own.
public func showsRest(_ set: SetToDo, numbersSetId: String?) -> Bool {
    guard let rest = set.rest, rest.leftS > 0, set.timer == nil, set.cardio == nil,
          set.setId != numbersSetId, set.timed || set.weighted || !set.noReps else { return false }
    let missing = (set.weighted && set.shownLoad == nil) || (!set.noReps && set.shownReps == nil)
        || (set.timed && set.goalS == nil)
    return !missing
}

/// The side of the icon in `room` under which the values take `values`; nil where there is no room for one.
public func restIconSize(room: Double, values: Double, most: Double, least: Double) -> Double? {
    let size = min(most, room - values)
    return size >= least ? size : nil
}
