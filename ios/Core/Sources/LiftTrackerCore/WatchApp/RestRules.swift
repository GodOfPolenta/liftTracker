// SPDX-License-Identifier: AGPL-3.0-or-later

/// How long the rest takes to give way to the numbers, and of it what the rest takes to go.
public let restFadeMs: Int64 = 300
public let restOutMs: Int64 = 120

/// How long the numbers called back during a rest stay without a touch or the crown.
public let numbersStayMs: Int64 = 8_000

/// Whether the rest is shown with the time left and the values to do: while it runs, before a set with load, reps or a time to
/// hold whose values are all known, until the numbers are asked for (`numbersSetId`). A cardio set has its own.
public func showsRest(_ set: SetToDo, numbersSetId: String?) -> Bool {
    guard let rest = set.rest, rest.leftS > 0, set.timer == nil, set.cardio == nil,
          set.setId != numbersSetId, set.timed || set.weighted || !set.noReps else { return false }
    let missing = (set.weighted && set.shownLoad == nil) || (!set.noReps && set.shownReps == nil)
        || (set.timed && set.goalS == nil)
    return !missing
}

/// Which of the `heights` of the time left, the largest first, fits in `room`: the first that does, else the last.
public func restTimeSize(room: Double, heights: [Double]) -> Int {
    heights.firstIndex { $0 <= room } ?? heights.count - 1
}

/// How long the icon of a new exercise is shown in all, and of it what it takes to come and to go.
public let pictureMs: Int64 = 2_500
public let pictureInMs: Int64 = 250
public let pictureOutMs: Int64 = 300

/// With this much rest left, or less, it would only be in the way.
public let pictureLeastRestS: Int64 = 5

/// Whether the icon of the exercise is up; `pastSetId` is the set whose icon has had its turn.
public func showsPicture(_ set: SetToDo, pastSetId: String?) -> Bool {
    set.picture != nil && set.setId != pastSetId
}

/// Whether a set that has just come due goes without its icon: it came `unseen`, or its rest is about to end.
public func picturePast(_ set: SetToDo, unseen: Bool) -> Bool {
    unseen || (set.rest.map { $0.leftS <= pictureLeastRestS } ?? false)
}
