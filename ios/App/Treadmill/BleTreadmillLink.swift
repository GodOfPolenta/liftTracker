// SPDX-License-Identifier: AGPL-3.0-or-later
import CoreBluetooth
import LiftTrackerCore

/// One cardio machine over CoreBluetooth (docs/cardio-machines.md). It takes the first service the machine
/// has, reads what it accepts, subscribes, and only then says that it is connected.
@MainActor
final class BleTreadmillLink: NSObject, TreadmillLink, CentralPeer, ControlPointPort {
    private static let connectTimeoutMs: Int64 = 20_000
    private static let setupTimeoutMs: Int64 = 5_000

    private enum Step {
        case idle, connecting, discovering, resistance, features, range, controlPoint, data, ready
    }

    private enum Source {
        case fitness(FtmsDataCharacteristic), cyclingPower, cyclingCadence

        var uuid: CBUUID {
            switch self {
            case let .fitness(data): BleUuid.of(data)
            case .cyclingPower: BleUuid.cyclingPowerMeasurement
            case .cyclingCadence: BleUuid.cscMeasurement
            }
        }
    }

    private struct Callbacks {
        let connected: @MainActor () -> Void
        let data: @MainActor (MachineData) -> Void
        let closed: @MainActor (Bool) -> Void
    }

    let id: String?
    let name: String?
    private(set) var control: TreadmillControl?
    private(set) var kind = MachineKind.treadmill
    private(set) var protocolName = "ftms"

    /// The kinds the machine advertises, or the one it was remembered as.
    private let expected: [MachineKind]
    private let central: BluetoothCentral
    private let scheduler: LiftTrackerCore.Scheduler
    private var peripheral: CBPeripheral?
    private var client: FtmsControlClient?
    private var characteristics: [CBUUID: CBCharacteristic] = [:]
    private var source: Source?
    private var inclination: InclinationRange?
    /// Kept also without a command for it: it tells a level reported ten times too high.
    private var levels: ResistanceRange?
    private var acceptsResistance = false
    private var crank = CrankCadence()
    private var callbacks: Callbacks?
    private var step = Step.idle
    private var deadline: LiftTrackerCore.Cancellable?
    private var setupLimit: LiftTrackerCore.Cancellable?
    private var readyToken: UUID?
    private var writes: [@MainActor () -> Void] = []

    init(
        id: String, name: String?, expected: [MachineKind], peripheral: CBPeripheral? = nil,
        central: BluetoothCentral, scheduler: LiftTrackerCore.Scheduler
    ) {
        self.id = id
        self.name = name
        self.expected = expected
        self.peripheral = peripheral
        self.central = central
        self.scheduler = scheduler
    }

    func open(
        onConnected: @escaping @MainActor () -> Void,
        onData: @escaping @MainActor (MachineData) -> Void,
        onClosed: @escaping @MainActor (_ failedToConnect: Bool) -> Void
    ) {
        release()
        callbacks = Callbacks(connected: onConnected, data: onData, closed: onClosed)
        step = .connecting
        deadline = scheduler.after(Self.connectTimeoutMs) { [weak self] in
            guard let self, self.step != .ready else { return }
            self.fail()
        }
        readyToken = central.whenReady { [weak self] usable in
            guard let self, self.step == .connecting else { return }
            // Retrieved again: after Bluetooth was reset the object of before is of no use.
            let found = usable ? self.id.flatMap { self.central.retrieve($0) } ?? self.peripheral : nil
            guard let found else {
                self.fail()
                return
            }
            self.peripheral = found
            found.delegate = self
            self.central.connect(found, peer: self)
        }
    }

    func close() {
        callbacks = nil
        release()
    }

    private func release() {
        step = .idle
        deadline?.cancel()
        setupLimit?.cancel()
        if let readyToken { central.forget(readyToken) }
        readyToken = nil
        client?.invalidate()
        client = nil
        control = nil
        writes = []
        characteristics = [:]
        source = nil
        inclination = nil
        levels = nil
        acceptsResistance = false
        crank = CrankCadence()
        if let peripheral { central.cancel(peripheral) }
    }

    /// The attempt or the connection is over.
    private func fail() {
        guard let callbacks else { return }
        let failedToConnect = step != .ready
        self.callbacks = nil
        release()
        peripheral = nil
        callbacks.closed(failedToConnect)
    }

    func peerConnected() {
        guard step == .connecting else { return }
        step = .discovering
        peripheral?.discoverServices([BleUuid.ftms, BleUuid.cyclingPower, BleUuid.cyclingCadence])
    }

    func peerClosed() { fail() }

    func write(_ bytes: [UInt8], failed: @escaping @MainActor () -> Void) {
        guard step == .ready, let peripheral, peripheral.state == .connected,
              let characteristic = characteristics[BleUuid.controlPoint]
        else {
            _ = scheduler.after(0, failed)
            return
        }
        writes.append(failed)
        peripheral.writeValue(Data(bytes), for: characteristic, type: .withResponse)
    }

    private func servicesDiscovered() {
        guard step == .discovering else { return }
        lookInto([BleUuid.ftms, BleUuid.cyclingPower, BleUuid.cyclingCadence])
    }

    /// Asks for the characteristics of the first of `services` that the machine has.
    private func lookInto(_ services: [CBUUID]) {
        let offered = peripheral?.services ?? []
        guard let service = services.compactMap({ uuid in offered.first { $0.uuid == uuid } }).first else {
            fail()
            return
        }
        peripheral?.discoverCharacteristics(nil, for: service)
    }

    private func characteristicsDiscovered(_ service: CBUUID, _ found: [CBCharacteristic]) {
        guard step == .discovering else { return }
        for characteristic in found { characteristics[characteristic.uuid] = characteristic }
        switch service {
        case BleUuid.ftms:
            let present = FtmsDataCharacteristic.allCases.filter { characteristics[BleUuid.of($0)] != nil }
            let chosen = FtmsDataCharacteristic.choose(advertised: expected, present: Set(present.map(\.uuid)))
            if let chosen { openFitness(chosen) } else { lookInto([BleUuid.cyclingPower, BleUuid.cyclingCadence]) }
        case BleUuid.cyclingPower:
            if characteristics[BleUuid.cyclingPowerMeasurement] != nil {
                openSensor(.cyclingPower, "cycling_power")
            } else {
                lookInto([BleUuid.cyclingCadence])
            }
        case BleUuid.cyclingCadence where characteristics[BleUuid.cscMeasurement] != nil:
            openSensor(.cyclingCadence, "cycling_cadence")
        default:
            fail()
        }
    }

    private func openSensor(_ sensor: Source, _ name: String) {
        source = sensor
        kind = .bike
        protocolName = name
        subscribeData()
    }

    private func openFitness(_ data: FtmsDataCharacteristic) {
        source = .fitness(data)
        kind = data.kind
        protocolName = "ftms"
        // A machine that does not finish this is recorded without commands.
        setupLimit = scheduler.after(Self.setupTimeoutMs) { [weak self] in
            guard let self, [.resistance, .features, .range, .controlPoint].contains(self.step) else { return }
            self.subscribeData()
        }
        if kind != .treadmill {
            if !read(BleUuid.resistanceRange, .resistance) { subscribeData() }
        } else if characteristics[BleUuid.controlPoint] == nil {
            subscribeData()
        } else if !read(BleUuid.feature, .features) {
            subscribeControlPoint()
        }
    }

    /// False when the machine does not have it.
    private func read(_ uuid: CBUUID, _ next: Step) -> Bool {
        guard let peripheral, let characteristic = characteristics[uuid] else { return false }
        step = next
        peripheral.readValue(for: characteristic)
        return true
    }

    private func subscribeControlPoint() {
        guard let characteristic = characteristics[BleUuid.controlPoint] else {
            subscribeData()
            return
        }
        step = .controlPoint
        peripheral?.setNotifyValue(true, for: characteristic)
    }

    private func subscribeData() {
        setupLimit?.cancel()
        guard let source, let characteristic = characteristics[source.uuid] else { return }
        step = .data
        peripheral?.setNotifyValue(true, for: characteristic)
    }

    private func notifying(_ uuid: CBUUID, _ on: Bool) {
        if uuid == BleUuid.controlPoint && step == .controlPoint {
            if on {
                let made = FtmsControlClient(
                    inclinationRange: inclination, resistanceRange: acceptsResistance ? levels : nil,
                    port: self, scheduler: scheduler)
                client = made
                control = made
            }
            subscribeData()
        } else if uuid == source?.uuid && step == .data {
            guard on, let callbacks else {
                fail()
                return
            }
            step = .ready
            deadline?.cancel()
            callbacks.connected()
        }
    }

    private func updated(_ uuid: CBUUID, _ value: [UInt8], ok: Bool) {
        switch uuid {
        case BleUuid.resistanceRange where step == .resistance:
            levels = ok ? (try? ResistanceRange.parse(value))?.usable : nil
            if levels == nil || !read(BleUuid.feature, .features) { subscribeData() }
        case BleUuid.feature where step == .features:
            featuresRead(ok ? try? MachineFeatures.parse(value) : nil)
        case BleUuid.inclinationRange where step == .range:
            inclination = ok ? (try? InclinationRange.parse(value))?.usable : nil
            subscribeControlPoint()
        case BleUuid.controlPoint where ok:
            client?.received(value)
        case source?.uuid where ok && step == .ready:
            if let data = decode(value) { callbacks?.data(data) }
        default:
            break
        }
    }

    private func featuresRead(_ features: MachineFeatures?) {
        let settings = features?.targetSettings ?? []
        if kind != .treadmill {
            // The resistance is the only command of the other machines.
            acceptsResistance = settings.contains(.resistance)
            if acceptsResistance { subscribeControlPoint() } else { subscribeData() }
        } else if !settings.contains(.inclination) || !read(BleUuid.inclinationRange, .range) {
            subscribeControlPoint()
        }
    }

    /// Nil for a notification shorter than its flags say, and for one without a value of use.
    private func decode(_ value: [UInt8]) -> MachineData? {
        switch source {
        case let .fitness(characteristic):
            guard var data = try? characteristic.parse(value) else { return nil }
            if let level = data.resistanceLevel { data.resistanceLevel = scaledLevel(level, levels) }
            return data
        case .cyclingPower:
            guard let measured = try? CyclingPowerMeasurement.parse(value) else { return nil }
            return MachineData(powerOutputW: measured.powerW, cadencePerMin: measured.crank.flatMap { cadence($0) })
        case .cyclingCadence:
            // A sensor that counts only the wheel gives nothing.
            let counted = (try? CscMeasurement.parse(value))?.crank
            return counted.flatMap { cadence($0) }.map { MachineData(cadencePerMin: $0) }
        case nil:
            return nil
        }
    }

    private func cadence(_ counted: CrankRevolutions) -> Double? {
        crank.update(counted, atMs: scheduler.elapsedMs)
    }

    private func written(ok: Bool) {
        guard !writes.isEmpty else { return }
        let failed = writes.removeFirst()
        if !ok { failed() }
    }
}

/// The central uses the main queue, so the delegate runs on the main actor.
extension BleTreadmillLink: CBPeripheralDelegate {
    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        MainActor.assumeIsolated { servicesDiscovered() }
    }

    nonisolated func peripheral(
        _ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?
    ) {
        let uuid = service.uuid
        let found = service.characteristics ?? []
        MainActor.assumeIsolated { characteristicsDiscovered(uuid, found) }
    }

    nonisolated func peripheral(
        _ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?
    ) {
        let uuid = characteristic.uuid
        let on = error == nil && characteristic.isNotifying
        MainActor.assumeIsolated { notifying(uuid, on) }
    }

    nonisolated func peripheral(
        _ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?
    ) {
        let uuid = characteristic.uuid
        let value = [UInt8](characteristic.value ?? Data())
        let ok = error == nil
        MainActor.assumeIsolated { updated(uuid, value, ok: ok) }
    }

    nonisolated func peripheral(
        _ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?
    ) {
        let ok = error == nil
        MainActor.assumeIsolated { written(ok: ok) }
    }
}
