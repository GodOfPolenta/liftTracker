// SPDX-License-Identifier: AGPL-3.0-or-later
import CoreBluetooth
import LiftTrackerCore

/// A device with the standard Heart Rate service, looked for only while wanted (`StrapMonitoring`).
@MainActor
final class BleStrapMonitor: NSObject, StrapMonitoring, CentralPeer {
    private static let scanMs: Int64 = 3_000
    private static let connectTimeoutMs: Int64 = 20_000
    private static let firstPauseMs: Int64 = 5_000
    private static let longestPauseMs: Int64 = 30_000

    private let central: BluetoothCentral
    private let scheduler: LiftTrackerCore.Scheduler
    private var fresh = FreshHeartRate()
    private var wanted = false
    private var excluded: String?
    private var pauseMs = BleStrapMonitor.firstPauseMs
    private var timer: LiftTrackerCore.Cancellable?
    private var scan: UUID?
    private var readyToken: UUID?
    private var seen: [String: ScanResult] = [:]
    private var peripheral: CBPeripheral?

    init(central: BluetoothCentral, scheduler: LiftTrackerCore.Scheduler) {
        self.central = central
        self.scheduler = scheduler
    }

    func bpm() -> Int? { fresh.get(scheduler.elapsedMs) }

    func setWanted(_ wanted: Bool, treadmillId: String?) {
        if wanted == self.wanted { return }
        self.wanted = wanted
        excluded = treadmillId
        if wanted {
            pauseMs = Self.firstPauseMs
            search()
        } else {
            drop()
        }
    }

    private func drop() {
        timer?.cancel()
        if let scan { central.stopScan(scan) }
        scan = nil
        if let readyToken { central.forget(readyToken) }
        readyToken = nil
        if let peripheral { central.cancel(peripheral) }
        peripheral = nil
        seen = [:]
        fresh.clear()
    }

    private func search() {
        drop()
        readyToken = central.whenReady { [weak self] usable in
            guard let self, self.wanted else { return }
            if usable { self.look() } else { self.retryLater() }
        }
    }

    private func look() {
        scan = central.startScan(services: [BleUuid.heartRate]) { [weak self] result in
            self?.seen[result.device.id] = result
        }
        timer = scheduler.after(Self.scanMs) { [weak self] in self?.choose() }
    }

    private func choose() {
        if let scan { central.stopScan(scan) }
        scan = nil
        let strongest = strongestStrap(seen.mapValues(\.device.rssi), excluded: excluded)
        guard let strongest, let found = seen[strongest]?.peripheral else {
            retryLater()
            return
        }
        peripheral = found
        found.delegate = self
        central.connect(found, peer: self)
        timer = scheduler.after(Self.connectTimeoutMs) { [weak self] in self?.retryLater() }
    }

    private func retryLater() {
        drop()
        if !wanted { return }
        timer = scheduler.after(pauseMs) { [weak self] in self?.search() }
        pauseMs = min(pauseMs * 2, Self.longestPauseMs)
    }

    func peerConnected() {
        timer?.cancel()
        peripheral?.discoverServices([BleUuid.heartRate])
    }

    func peerClosed() { retryLater() }

    private func servicesDiscovered() {
        guard let service = peripheral?.services?.first(where: { $0.uuid == BleUuid.heartRate }) else {
            retryLater()
            return
        }
        peripheral?.discoverCharacteristics([BleUuid.heartRateMeasurement], for: service)
    }

    private func subscribe(_ found: [CBCharacteristic]) {
        guard let characteristic = found.first(where: { $0.uuid == BleUuid.heartRateMeasurement }) else {
            retryLater()
            return
        }
        peripheral?.setNotifyValue(true, for: characteristic)
    }

    private func received(_ value: [UInt8]) {
        if !wanted { return }
        fresh.set(HeartRateMeasurement.parse(value), atMs: scheduler.elapsedMs)
        pauseMs = Self.firstPauseMs
    }
}

extension BleStrapMonitor: CBPeripheralDelegate {
    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        MainActor.assumeIsolated { servicesDiscovered() }
    }

    nonisolated func peripheral(
        _ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?
    ) {
        let found = service.characteristics ?? []
        MainActor.assumeIsolated { subscribe(found) }
    }

    nonisolated func peripheral(
        _ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?
    ) {
        guard error == nil, let data = characteristic.value else { return }
        let value = [UInt8](data)
        MainActor.assumeIsolated { received(value) }
    }
}
