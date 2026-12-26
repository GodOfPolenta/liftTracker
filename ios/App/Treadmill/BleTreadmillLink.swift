// SPDX-License-Identifier: AGPL-3.0-or-later
import CoreBluetooth
import LiftTrackerCore

/// One FTMS treadmill over CoreBluetooth. It reads what the machine accepts, subscribes, and only then says
/// that it is connected.
@MainActor
final class BleTreadmillLink: NSObject, TreadmillLink, CentralPeer, ControlPointPort {
    private static let connectTimeoutMs: Int64 = 20_000
    private static let setupTimeoutMs: Int64 = 5_000

    private enum Step {
        case idle, connecting, discovering, features, range, controlPoint, data, ready
    }

    private struct Callbacks {
        let connected: @MainActor () -> Void
        let data: @MainActor (TreadmillData) -> Void
        let closed: @MainActor (Bool) -> Void
    }

    let id: String?
    let name: String?
    private(set) var control: TreadmillControl?

    private let central: BluetoothCentral
    private let scheduler: LiftTrackerCore.Scheduler
    private var peripheral: CBPeripheral?
    private var client: FtmsControlClient?
    private var characteristics: [CBUUID: CBCharacteristic] = [:]
    private var inclination: InclinationRange?
    private var callbacks: Callbacks?
    private var step = Step.idle
    private var deadline: LiftTrackerCore.Cancellable?
    private var setupLimit: LiftTrackerCore.Cancellable?
    private var readyToken: UUID?
    private var writes: [@MainActor () -> Void] = []

    init(
        id: String, name: String?, peripheral: CBPeripheral? = nil,
        central: BluetoothCentral, scheduler: LiftTrackerCore.Scheduler
    ) {
        self.id = id
        self.name = name
        self.peripheral = peripheral
        self.central = central
        self.scheduler = scheduler
    }

    func open(
        onConnected: @escaping @MainActor () -> Void,
        onData: @escaping @MainActor (TreadmillData) -> Void,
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
        inclination = nil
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
        peripheral?.discoverServices([BleUuid.ftms])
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
        guard step == .discovering, let peripheral else { return }
        guard let service = peripheral.services?.first(where: { $0.uuid == BleUuid.ftms }) else {
            fail()
            return
        }
        peripheral.discoverCharacteristics(
            [BleUuid.feature, BleUuid.treadmillData, BleUuid.inclinationRange, BleUuid.controlPoint], for: service)
    }

    private func characteristicsDiscovered(_ found: [CBCharacteristic]) {
        guard step == .discovering else { return }
        for characteristic in found { characteristics[characteristic.uuid] = characteristic }
        guard characteristics[BleUuid.treadmillData] != nil else {
            fail()
            return
        }
        guard characteristics[BleUuid.controlPoint] != nil else {
            subscribeData()
            return
        }
        // A machine that does not finish this is recorded without commands.
        setupLimit = scheduler.after(Self.setupTimeoutMs) { [weak self] in
            guard let self, [.features, .range, .controlPoint].contains(self.step) else { return }
            self.subscribeData()
        }
        if let feature = characteristics[BleUuid.feature] {
            step = .features
            peripheral?.readValue(for: feature)
        } else {
            subscribeControlPoint()
        }
    }

    private func subscribeControlPoint() {
        guard let characteristic = characteristics[BleUuid.controlPoint] else { return }
        step = .controlPoint
        peripheral?.setNotifyValue(true, for: characteristic)
    }

    private func subscribeData() {
        setupLimit?.cancel()
        guard let characteristic = characteristics[BleUuid.treadmillData] else { return }
        step = .data
        peripheral?.setNotifyValue(true, for: characteristic)
    }

    private func notifying(_ uuid: CBUUID, _ on: Bool) {
        if uuid == BleUuid.controlPoint && step == .controlPoint {
            if on {
                let made = FtmsControlClient(inclinationRange: inclination, port: self, scheduler: scheduler)
                client = made
                control = made
            }
            subscribeData()
        } else if uuid == BleUuid.treadmillData && step == .data {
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
        case BleUuid.feature where step == .features:
            let features = ok ? try? MachineFeatures.parse(value) : nil
            if features?.targetSettings.contains(.inclination) == true,
               let range = characteristics[BleUuid.inclinationRange] {
                step = .range
                peripheral?.readValue(for: range)
            } else {
                subscribeControlPoint()
            }
        case BleUuid.inclinationRange where step == .range:
            inclination = ok ? (try? InclinationRange.parse(value))?.usable : nil
            subscribeControlPoint()
        case BleUuid.controlPoint where ok:
            client?.received(value)
        case BleUuid.treadmillData where ok && step == .ready:
            // A notification shorter than its flags say is dropped.
            if let data = try? TreadmillData.parse(value) { callbacks?.data(data) }
        default:
            break
        }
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
        let found = service.characteristics ?? []
        MainActor.assumeIsolated { characteristicsDiscovered(found) }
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
