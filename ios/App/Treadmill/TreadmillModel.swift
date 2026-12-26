// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI
import UIKit

/// What the treadmill screen shows: the recording, the scan and the saved sessions. Connection and
/// recording live in `TreadmillRecording`.
@MainActor
final class TreadmillModel: ObservableObject {
    @Published private(set) var state: TreadmillState
    @Published private(set) var scanning = false
    @Published private(set) var devices: [FoundDevice] = []
    @Published private(set) var scanFailed = false
    @Published private(set) var sessions: CardioList

    /// A set was filled by one press: the screen goes back to the page.
    var onFilledSet: (@MainActor () -> Void)?
    /// A session was saved: the app sends it.
    var onSessionsChanged: (@MainActor () -> Void)?
    var onStateChanged: (@MainActor (TreadmillState) -> Void)?
    /// The screen was opened with no treadmill connected.
    var onOpened: (@MainActor () -> Void)?

    private let recording: TreadmillRecording
    private let cardio: CardioSync
    private let scheduler: LiftTrackerCore.Scheduler
    private let memory: TreadmillMemory
    /// Nil for the demo screens, which have no Bluetooth.
    private let central: BluetoothCentral?

    private var found = FoundDevices()
    private var peripherals: [String: ScanResult] = [:]
    private var scan: UUID?
    private var readyToken: UUID?
    /// The treadmill to connect to as soon as the current scan sees it.
    private var wanted: String?
    private var shown = false
    /// The button waiting for the permission answer: true starts the belt.
    private var pressed: Bool?

    init(
        recording: TreadmillRecording, cardio: CardioSync, scheduler: LiftTrackerCore.Scheduler,
        memory: TreadmillMemory, central: BluetoothCentral?
    ) {
        self.recording = recording
        self.cardio = cardio
        self.scheduler = scheduler
        self.memory = memory
        self.central = central
        state = recording.state
        sessions = cardio.list
        recording.onChange = { [weak self] next in
            self?.state = next
            self?.keepScreenOn()
            self?.onStateChanged?(next)
        }
        recording.onFilledSet = { [weak self] in self?.onFilledSet?() }
        cardio.onChange = { [weak self] list in self?.sessions = list }
    }

    /// Demo screens only: devices as a scan would show them.
    func showFound(_ list: [FoundDevice]) {
        scanning = true
        devices = list
    }

    var elapsedMs: Int64 { scheduler.elapsedMs }

    /// Opening the screen connects to the remembered treadmill by itself.
    func open() {
        shown = true
        recording.sessionName = L("treadmill_record_title")
        recording.entered()
        cardio.refresh()
        onSessionsChanged?()
        keepScreenOn()
        // Before connecting, also the first time: an automation may have to power the machine on.
        if state.phase == .idle { onOpened?() }
        // Without the permission the button asks for it, as usual.
        guard state.phase == .idle, let central, central.allowed, let last = memory.treadmill else { return }
        recording.connect(BleTreadmillLink(
            id: last.id, name: last.name ?? last.id, central: central, scheduler: scheduler))
    }

    /// Leaving the screen drops the link unless a session is being recorded.
    func leave() {
        shown = false
        pressed = nil
        stopScan()
        recording.disconnect()
        keepScreenOn()
    }

    /// In the background nobody watches the countdown.
    func enteredBackground() {
        pressed = nil
        recording.cancelStart()
    }

    func startScan() {
        guard let central, scan == nil, readyToken == nil else { return }
        wanted = memory.treadmill?.id
        found.clear()
        peripherals = [:]
        devices = []
        scanFailed = false
        scanning = true
        readyToken = central.whenReady { [weak self] usable in
            guard let self, self.scanning else { return }
            self.readyToken = nil
            guard usable else {
                self.scanning = false
                self.scanFailed = true
                return
            }
            // Every device, as on Android: not every treadmill advertises the service. Those that do come first.
            self.scan = central.startScan(services: nil) { [weak self] result in self?.saw(result) }
        }
    }

    func stopScan() {
        if let scan { central?.stopScan(scan) }
        if let readyToken { central?.forget(readyToken) }
        scan = nil
        readyToken = nil
        scanning = false
        devices = []
    }

    func connect(_ device: FoundDevice) {
        // Only once per scan.
        wanted = nil
        guard let central, let peripheral = peripherals[device.id]?.peripheral else { return }
        stopScan()
        recording.connect(BleTreadmillLink(
            id: device.id, name: device.name ?? device.id, peripheral: peripheral,
            central: central, scheduler: scheduler))
    }

    func disconnect() { recording.disconnect() }

    /// The explicit press on the screen: the belt starts, or only the recording.
    func press(belt: Bool) {
        pressed = belt
        guard central != nil else {
            goOn()
            return
        }
        // It goes on whatever the answer: without it only the notifications are missing.
        Task {
            await NotificationPermission.request()
            goOn()
        }
    }

    private func goOn() {
        guard let belt = pressed, shown || central == nil else { return }
        pressed = nil
        let name = L("treadmill_record_title")
        if belt { recording.startBelt(name) } else { recording.start(name) }
    }

    func cancelStart() { recording.cancelStart() }
    func endNow() { recording.endNow() }
    func stopRecording() { recording.stop() }
    func stopBelt() { recording.stopBelt() }
    func discard() { recording.discard() }
    func setHolding(_ on: Bool) { recording.setHolding(on) }
    func setRange(_ range: HeartRange) { recording.setRange(range) }

    func save() {
        let forWorkout = recording.save()
        cardio.refresh()
        onSessionsChanged?()
        if forWorkout { onFilledSet?() }
    }

    func delete(_ id: String) { cardio.delete(id) }

    private func saw(_ result: ScanResult) {
        found.add(result.device)
        peripherals[result.device.id] = result
        devices = found.list
        if result.device.id == wanted { connect(result.device) }
    }

    /// The values and the button that stops the belt stay in reach while walking.
    private func keepScreenOn() {
        UIApplication.shared.isIdleTimerDisabled = shown && (state.phase == .recording || state.startCountdown != nil)
    }
}
