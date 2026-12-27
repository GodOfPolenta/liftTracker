// SPDX-License-Identifier: AGPL-3.0-or-later
import CoreBluetooth
import LiftTrackerCore
import SwiftUI

/// The 16-bit identifiers of the services and characteristics used.
enum BleUuid {
    static var ftms: CBUUID { CBUUID(string: "1826") }
    static var feature: CBUUID { CBUUID(string: "2ACC") }
    static var inclinationRange: CBUUID { CBUUID(string: "2AD5") }
    static var resistanceRange: CBUUID { CBUUID(string: "2AD6") }
    static var controlPoint: CBUUID { CBUUID(string: "2AD9") }
    static var heartRate: CBUUID { CBUUID(string: "180D") }
    static var heartRateMeasurement: CBUUID { CBUUID(string: "2A37") }
    static var cyclingPower: CBUUID { CBUUID(string: "1818") }
    static var cyclingPowerMeasurement: CBUUID { CBUUID(string: "2A63") }
    static var cyclingCadence: CBUUID { CBUUID(string: "1816") }
    static var cscMeasurement: CBUUID { CBUUID(string: "2A5B") }

    /// The short identifier of a characteristic with data.
    static func of(_ data: FtmsDataCharacteristic) -> CBUUID {
        CBUUID(string: String(data.uuid.dropFirst(4).prefix(4)))
    }
}

/// Who asked for a connection.
@MainActor
protocol CentralPeer: AnyObject {
    func peerConnected()
    func peerClosed()
}

struct ScanResult {
    let peripheral: CBPeripheral
    let device: FoundDevice
}

/// The one `CBCentralManager` of the app, shared by the cardio machine and the heart rate sensor. Making the
/// manager asks for the Bluetooth permission, so it is made only when first needed.
@MainActor
final class BluetoothCentral: NSObject, ObservableObject {
    @Published private(set) var state = CBManagerState.unknown
    var log: EventLogging?

    private struct Scan {
        let services: [CBUUID]?
        let found: @MainActor (ScanResult) -> Void
    }

    private var manager: CBCentralManager?
    private var scans: [UUID: Scan] = [:]
    private var peers: [UUID: CentralPeer] = [:]
    private var waiting: [UUID: @MainActor (Bool) -> Void] = [:]

    var allowed: Bool { CBCentralManager.authorization == .allowedAlways }

    var denied: Bool {
        CBCentralManager.authorization == .denied || CBCentralManager.authorization == .restricted
    }

    private func activate() {
        if manager == nil { manager = CBCentralManager(delegate: self, queue: nil) }
    }

    /// Calls `action` once, with true when Bluetooth can be used.
    @discardableResult
    func whenReady(_ action: @escaping @MainActor (Bool) -> Void) -> UUID {
        activate()
        let token = UUID()
        waiting[token] = action
        if state != .unknown && state != .resetting {
            DispatchQueue.main.async {
                MainActor.assumeIsolated { self.answer(token) }
            }
        }
        return token
    }

    func forget(_ token: UUID) { waiting[token] = nil }

    /// Nil `services` shows every device.
    func startScan(services: [CBUUID]?, found: @escaping @MainActor (ScanResult) -> Void) -> UUID {
        activate()
        let token = UUID()
        scans[token] = Scan(services: services, found: found)
        applyScans()
        return token
    }

    func stopScan(_ token: UUID) {
        scans[token] = nil
        applyScans()
    }

    /// A device connected to before, found without a scan.
    func retrieve(_ id: String) -> CBPeripheral? {
        guard state == .poweredOn, let uuid = UUID(uuidString: id) else { return nil }
        return manager?.retrievePeripherals(withIdentifiers: [uuid]).first
    }

    /// The system waits for the device as long as it takes; the caller sets its own limit.
    func connect(_ peripheral: CBPeripheral, peer: CentralPeer) {
        peers[peripheral.identifier] = peer
        manager?.connect(peripheral)
    }

    func cancel(_ peripheral: CBPeripheral) {
        peers[peripheral.identifier] = nil
        if state == .poweredOn { manager?.cancelPeripheralConnection(peripheral) }
    }

    private func answer(_ token: UUID) {
        waiting.removeValue(forKey: token)?(state == .poweredOn)
    }

    private func applyScans() {
        guard let manager, state == .poweredOn else { return }
        manager.stopScan()
        if scans.isEmpty { return }
        var services: [CBUUID]? = []
        for scan in scans.values {
            if let wanted = scan.services, let all = services {
                services = all + wanted.filter { !all.contains($0) }
            } else {
                services = nil
            }
        }
        manager.scanForPeripherals(withServices: services)
    }

    private func stateChanged(_ next: CBManagerState) {
        state = next
        if next == .unknown { return }
        if next == .poweredOn {
            for token in Array(waiting.keys) { answer(token) }
            applyScans()
            return
        }
        log?.error(where: "bluetooth", message: "state \(next.rawValue)")
        // While resetting, who waits goes on waiting.
        if next != .resetting {
            for token in Array(waiting.keys) { answer(token) }
        }
        // The connections are gone without a word about each.
        let lost = Array(peers.values)
        peers = [:]
        for peer in lost { peer.peerClosed() }
    }

    private func discovered(
        _ peripheral: CBPeripheral, name: String?, services: [CBUUID], fitness: [UInt8]?, rssi: Int
    ) {
        let device = FoundDevice(
            id: peripheral.identifier.uuidString, name: name, rssi: rssi,
            advertisesFtms: services.contains(BleUuid.ftms),
            advertisesSensor: services.contains(BleUuid.cyclingPower) || services.contains(BleUuid.cyclingCadence),
            kinds: FtmsDataCharacteristic.advertisedKinds(fitness))
        let result = ScanResult(peripheral: peripheral, device: device)
        for scan in scans.values {
            if let wanted = scan.services, !wanted.contains(where: services.contains) { continue }
            scan.found(result)
        }
    }

    private func connected(_ peripheral: CBPeripheral) {
        peers[peripheral.identifier]?.peerConnected()
    }

    private func closed(_ peripheral: CBPeripheral, error: Error?) {
        if let error { log?.error(where: "bluetooth", message: error.localizedDescription) }
        // A late word about an earlier connection of a device connected again.
        if peripheral.state == .connected { return }
        peers.removeValue(forKey: peripheral.identifier)?.peerClosed()
    }
}

/// The manager is made with the main queue, so the delegate runs on the main actor.
extension BluetoothCentral: CBCentralManagerDelegate {
    nonisolated func centralManagerDidUpdateState(_ central: CBCentralManager) {
        let next = central.state
        MainActor.assumeIsolated { stateChanged(next) }
    }

    nonisolated func centralManager(
        _ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any], rssi RSSI: NSNumber
    ) {
        let name = peripheral.name ?? advertisementData[CBAdvertisementDataLocalNameKey] as? String
        let services = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []
        let data = advertisementData[CBAdvertisementDataServiceDataKey] as? [CBUUID: Data]
        let fitness = data?[BleUuid.ftms].map { [UInt8]($0) }
        // 127 means that the strength is not known.
        let rssi = RSSI.intValue == 127 ? -127 : RSSI.intValue
        MainActor.assumeIsolated {
            discovered(peripheral, name: name, services: services, fitness: fitness, rssi: rssi)
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        MainActor.assumeIsolated { connected(peripheral) }
    }

    nonisolated func centralManager(
        _ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?
    ) {
        MainActor.assumeIsolated { closed(peripheral, error: error) }
    }

    nonisolated func centralManager(
        _ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?
    ) {
        MainActor.assumeIsolated { closed(peripheral, error: error) }
    }
}
