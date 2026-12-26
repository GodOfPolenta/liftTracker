// SPDX-License-Identifier: AGPL-3.0-or-later

/// A source of heart rate during a treadmill session.
@MainActor
public protocol LiveHeartSource: AnyObject {
    /// The reading, or nil when there is none younger than 10 s.
    func bpm() -> Int?
}

/// A device with the standard Heart Rate service, looked for only while wanted.
///
/// While wanted: scan 3 s for the service, connect to `strongestStrap`, keep the readings in a
/// `FreshHeartRate`; after a failure or a lost link wait 5 s, doubling up to 30 s, and start
/// again. A reading sets the pause back to 5 s. Not wanted: drop the link and forget the reading.
@MainActor
public protocol StrapMonitoring: LiveHeartSource {
    /// Called every second. `treadmillId` is never taken for a strap.
    func setWanted(_ wanted: Bool, treadmillId: String?)
}

@MainActor
public final class NoHeartSource: LiveHeartSource {
    public init() {}
    public func bpm() -> Int? { nil }
}

@MainActor
public final class NoStrap: StrapMonitoring {
    public init() {}
    public func bpm() -> Int? { nil }
    public func setWanted(_ wanted: Bool, treadmillId: String?) {}
}

/// Where heart rate comes from besides the treadmill.
@MainActor
public struct HeartSources {
    public let watch: LiveHeartSource
    public let strap: StrapMonitoring

    public init(watch: LiveHeartSource? = nil, strap: StrapMonitoring? = nil) {
        self.watch = watch ?? NoHeartSource()
        self.strap = strap ?? NoStrap()
    }
}
