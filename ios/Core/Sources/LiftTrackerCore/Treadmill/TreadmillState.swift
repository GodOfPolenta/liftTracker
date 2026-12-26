// SPDX-License-Identifier: AGPL-3.0-or-later

/// Raw values are the names in the test log.
public enum TreadmillPhase: String, Sendable {
    case idle, connecting, connected, recording
}

public enum TreadmillNotice: String, Sendable {
    case connectionFailed = "connection_failed"
    case disconnected
    case linkLost = "link_lost"
    case nothingRecorded = "nothing_recorded"
    case notSaved = "not_saved"
    case stopFailed = "stop_failed"
    case startFailed = "start_failed"
}

/// Latest values of the machine, and the heart rate of the best source.
public struct LiveTreadmill: Equatable, Sendable {
    public var speedMps: Double?
    public var inclinePercent: Double?
    public var distanceM: Double?
    public var heartRateBpm: Int?
    public var heartSource: HeartSource?
    public var cadencePerMin: Double?
    public var powerW: Int?
    public var resistanceLevel: Double?
    /// A heart rate was there at some time on this connection.
    public var heartSeen = false
}

/// The resistance of a machine other than a treadmill.
public struct ResistanceState: Equatable, Sendable {
    /// What the connected machine accepts; nil hides the buttons.
    public var range: ResistanceRange?
    /// A command waits for its answer.
    public var busy = false
    /// How the last command failed; nil when it did not.
    public var failure: CommandResult?
}

/// The heart rate range and what the incline control does with it.
public struct RangeState: Equatable, Sendable {
    public var range = HeartRange()
    /// What the connected machine accepts; nil hides the control.
    public var machine: InclinationRange?
    public var on = false
    public var status = InclineStatus.off
    public var offReason: InclineOff?
}

public struct TreadmillState: Equatable, Sendable {
    public var phase = TreadmillPhase.idle
    /// The kind of the machine connected last; nil while it is not known.
    public var kind: MachineKind?
    public var deviceName: String?
    /// True while recording without a link, waiting for it to come back.
    public var reconnecting = false
    public var live = LiveTreadmill()
    /// Monotonic and wall-clock start of the running session, in milliseconds.
    public var startedElapsedMs: Int64?
    public var startedAtMs: Int64?
    /// A finished session waiting for Save or Discard.
    public var finished: CardioHeader?
    public var notice: TreadmillNotice?
    public var control = RangeState()
    public var resistance = ResistanceState()
    /// The connected machine can be told to stop the belt.
    public var canStopBelt = false
    /// Seconds left before the belt is started; nil without a countdown.
    public var startCountdown: Int?
    /// The start was sent and the belt is not moving yet.
    public var startingBelt = false
    /// The set was ticked and everything ends in a few seconds.
    public var ending = false
    /// The belt was told to stop and has not been seen still yet.
    public var stoppingBelt = false

    /// A session is recorded, or the belt is still being checked after one: keep the app alive.
    public var needsKeepAlive: Bool { phase == .recording || stoppingBelt }
}
