// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

// The screens around a workout: the routines, the question on finishing, the workout kept on the watch.

/// How long a hint stands in place of the lines on top.
public let hintMs: Int64 = 6_000

/// Where the person is among the routines: nothing here starts anything.
public struct RoutineNav: Equatable, Sendable {
    public var listOpen: Bool
    /// Id of the prepared workout tapped in the list.
    public var picked: String?

    public init(listOpen: Bool = false, picked: String? = nil) {
        self.listOpen = listOpen
        self.picked = picked
    }

    public func openList() -> RoutineNav { RoutineNav(listOpen: true) }

    public func pick(_ id: String) -> RoutineNav { RoutineNav(listOpen: listOpen, picked: id) }

    /// One step back, or nil on the first screen.
    public func back() -> RoutineNav? {
        if picked != nil { return RoutineNav(listOpen: listOpen) }
        return listOpen ? RoutineNav() : nil
    }

    /// Back to the list when the routine picked is not in `routines` any more.
    public func within(_ routines: WatchRoutines?) -> RoutineNav {
        guard let picked, routines?.find(picked) == nil else { return self }
        return RoutineNav(listOpen: listOpen)
    }

    public var showsList: Bool { listOpen && picked == nil }
}

/// A routine as the first screen shows it.
public struct RoutineFace: Equatable, Identifiable, Sendable {
    public var id: String
    public var name: String
    public var about: String
    public var line: String?

    public init(id: String, name: String, about: String, line: String?) {
        self.id = id
        self.name = name
        self.about = about
        self.line = line
    }
}

public struct RoutineScreenState: Equatable, Sendable {
    /// The one proposed, or the one picked from the list.
    public var face: RoutineFace
    /// The list: every routine but the proposed one.
    public var others: [RoutineFace]

    public init(face: RoutineFace, others: [RoutineFace]) {
        self.face = face
        self.others = others
    }
}

/// Nil without routines. `date` is the local day, yyyy-MM-dd.
public func routineScreenState(_ routines: WatchRoutines?, begun: Set<String>, date: String, nav: RoutineNav) -> RoutineScreenState? {
    let faces = (routines?.forDay(date, begun: begun) ?? []).map {
        RoutineFace(id: $0.routine.workout.id, name: $0.routine.workout.name, about: $0.routine.about, line: $0.line)
    }
    guard let proposed = faces.first else { return nil }
    return RoutineScreenState(face: faces.first { $0.id == nav.picked } ?? proposed, others: Array(faces.dropFirst()))
}

/// The day as the messages write it, whatever the calendar of the person.
public func localDay(_ date: Date, timeZone: TimeZone = .current) -> String {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = timeZone
    let day = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", day.year ?? 0, day.month ?? 0, day.day ?? 0)
}

/// The workout finished on this watch.
public struct EndedHere: Equatable, Sendable {
    public var workoutId: String
    /// Number of its `end` in the queue.
    public var seq: Int64
    /// Without a set done: thrown away.
    public var deleted: Bool
    /// Until when (monotonic) the phone is waited for before saying it is kept on the watch.
    public var waitUntilElapsedMs: Int64
    /// The phone has the `end`.
    public var acked = false

    public init(workoutId: String, seq: Int64, deleted: Bool, waitUntilElapsedMs: Int64, acked: Bool = false) {
        self.workoutId = workoutId
        self.seq = seq
        self.deleted = deleted
        self.waitUntilElapsedMs = waitUntilElapsedMs
        self.acked = acked
    }

    /// After `queue` dropped what the phone acknowledged.
    func acknowledged(_ queue: EventQueue) -> EndedHere {
        var next = self
        next.acked = acked || !queue.events.contains { $0.seq == seq }
        return next
    }
}

public enum EndedScreen: Equatable, Sendable {
    case none
    /// A moment for the phone to answer.
    case waiting
    /// "Workout saved on the watch".
    case saved
}

public func endedScreen(_ ended: EndedHere?, hasWorkout: Bool, nowElapsedMs: Int64) -> EndedScreen {
    guard let ended, !hasWorkout, !ended.deleted, !ended.acked else { return .none }
    return nowElapsedMs < ended.waitUntilElapsedMs ? .waiting : .saved
}

/// Which of the screens of the watch app is up.
public enum WatchScreen: Equatable, Sendable {
    /// "Finish the workout?".
    case question
    /// The set to do, all sets done, or the missing permission.
    case workout
    /// The list of the workout, only to look at.
    case exercises
    /// A moment for the phone to answer.
    case blank
    case saved
    case list
    case routine
    case noRoutines
}

public func watchScreen(_ state: WorkoutScreenState, asked: Bool, exercises: Bool = false, routine: RoutineNav?) -> WatchScreen {
    if state.hasWorkout {
        if asked && state.canFinish { return .question }
        return exercises ? .exercises : .workout
    }
    if state.permissionMissing { return .workout }
    switch state.ended {
    case .waiting: return .blank
    case .saved: return .saved
    case .none: break
    }
    guard let routine else { return .noRoutines }
    return routine.showsList ? .list : .routine
}
