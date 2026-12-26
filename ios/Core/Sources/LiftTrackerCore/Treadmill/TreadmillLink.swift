// SPDX-License-Identifier: AGPL-3.0-or-later

/// One cardio machine the app can connect to, again and again. `TreadmillRecording` does the retrying.
@MainActor
public protocol TreadmillLink: AnyObject {
    /// The Bluetooth identifier.
    var id: String? { get }
    var name: String? { get }

    /// Known once connected.
    var kind: MachineKind { get }

    /// Known once connected: `ftms`, `cycling_power` or `cycling_cadence`.
    var protocolName: String { get }

    /// Commands of the current connection, set before `onConnected`; nil when the machine takes
    /// none, and while there is no connection.
    var control: TreadmillControl? { get }

    /// Makes one attempt: connects, reads what the machine accepts, subscribes, calls
    /// `onConnected` and then `onData` for every notification. `onClosed` is called once when the
    /// link drops or cannot be made (true), also when connecting takes more than 20 s.
    /// Never calls back after `close`.
    func open(
        onConnected: @escaping @MainActor () -> Void,
        onData: @escaping @MainActor (MachineData) -> Void,
        onClosed: @escaping @MainActor (_ failedToConnect: Bool) -> Void
    )

    /// Drops the connection or the attempt and invalidates the control. May be called again.
    func close()
}

extension TreadmillLink {
    public var kind: MachineKind { .treadmill }
    public var protocolName: String { "ftms" }
}

/// A device seen by a scan.
public struct FoundDevice: Equatable, Sendable, Identifiable {
    public let id: String
    public let name: String?
    public let rssi: Int
    public let advertisesFtms: Bool
    /// A cycling power or cycling speed and cadence sensor.
    public let advertisesSensor: Bool
    /// The kinds a fitness machine advertises.
    public let kinds: [MachineKind]

    public var isMachine: Bool { advertisesFtms || advertisesSensor }

    public init(
        id: String, name: String?, rssi: Int, advertisesFtms: Bool, advertisesSensor: Bool = false,
        kinds: [MachineKind] = []
    ) {
        self.id = id
        self.name = name
        self.rssi = rssi
        self.advertisesFtms = advertisesFtms
        self.advertisesSensor = advertisesSensor
        self.kinds = kinds
    }
}

/// The devices seen by one scan: named ones and cardio machines, the latter first.
public struct FoundDevices {
    private var seen: Set<String> = []
    public private(set) var list: [FoundDevice] = []

    public init() {}

    public mutating func clear() {
        seen = []
        list = []
    }

    /// Adds or refreshes a device; true when it was not seen before.
    @discardableResult
    public mutating func add(_ device: FoundDevice) -> Bool {
        let isNew = seen.insert(device.id).inserted
        list = (list.filter { $0.id != device.id } + [device])
            .filter { $0.name != nil || $0.isMachine }
            .sorted { a, b in
                a.isMachine == b.isMachine ? a.rssi > b.rssi : a.isMachine
            }
        return isNew
    }
}
