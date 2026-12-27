// SPDX-License-Identifier: AGPL-3.0-or-later
#if DEBUG
import Foundation
import LiftTrackerCore

/// A clock moved by hand, so that a demo state stands still.
@MainActor
private final class DemoScheduler: LiftTrackerCore.Scheduler {
    private final class Planned: LiftTrackerCore.Cancellable {
        let atMs: Int64
        var action: (@MainActor () -> Void)?

        init(atMs: Int64, action: @escaping @MainActor () -> Void) {
            self.atMs = atMs
            self.action = action
        }

        func cancel() { action = nil }
    }

    private(set) var elapsedMs: Int64 = 0
    private let startMs = Int64(Date().timeIntervalSince1970 * 1000) - 20 * 60 * 1000
    private var planned: [Planned] = []

    var nowMs: Int64 { startMs + elapsedMs }

    func after(_ delayMs: Int64, _ action: @escaping @MainActor () -> Void) -> LiftTrackerCore.Cancellable {
        let next = Planned(atMs: elapsedMs + max(delayMs, 0), action: action)
        planned.append(next)
        return next
    }

    func advance(_ ms: Int64) {
        let end = elapsedMs + ms
        while true {
            planned.removeAll { $0.action == nil }
            guard let next = planned.filter({ $0.atMs <= end }).min(by: { $0.atMs < $1.atMs }) else { break }
            elapsedMs = next.atMs
            let action = next.action
            next.action = nil
            action?()
        }
        elapsedMs = end
    }
}

@MainActor
private final class DemoControl: TreadmillControl {
    let inclinationRange: InclinationRange? = InclinationRange(minPercent: 0, maxPercent: 15, incrementPercent: 1)
    let resistanceRange: ResistanceRange? = ResistanceRange(min: 1, max: 16, increment: 1)
    var stops = true

    func setIncline(_ percent: Double, completion: @escaping @MainActor (Bool) -> Void) -> LiftTrackerCore.Cancellable {
        completion(true)
        return Nothing()
    }

    func stopBelt(completion: @escaping @MainActor (Bool) -> Void) -> LiftTrackerCore.Cancellable {
        completion(stops)
        return Nothing()
    }

    func startBelt(completion: @escaping @MainActor (Bool) -> Void) -> LiftTrackerCore.Cancellable {
        completion(true)
        return Nothing()
    }

    private final class Nothing: LiftTrackerCore.Cancellable {
        func cancel() {}
    }
}

/// A machine that connects at once and sends what the demo tells it to.
@MainActor
private final class DemoLink: TreadmillLink {
    let id: String? = "demo"
    let kind: MachineKind
    var name: String? { kind == .treadmill ? "FTMS Treadmill" : "FTMS Bike" }
    let demoControl = DemoControl()
    var control: TreadmillControl? { demoControl }
    init(_ kind: MachineKind) { self.kind = kind }

    private var data: (@MainActor (MachineData) -> Void)?

    func open(
        onConnected: @escaping @MainActor () -> Void,
        onData: @escaping @MainActor (MachineData) -> Void,
        onClosed: @escaping @MainActor (_ failedToConnect: Bool) -> Void
    ) {
        data = onData
        onConnected()
    }

    func close() { data = nil }

    func send(_ value: MachineData) { data?(value) }

    func send(speedKmh: Double, incline: Double, distanceM: Int) {
        data?(MachineData(
            speedMps: speedKmh / 3.6, totalDistanceM: distanceM, inclinationPercent: incline))
    }
}

@MainActor
private final class DemoHeart: LiveHeartSource {
    func bpm() -> Int? { 128 }
}

/// The treadmill screen in the state of a screenshot, made by the real recording with a fake machine.
@MainActor
enum DemoTreadmill {
    static func model(_ screen: String) -> TreadmillModel {
        let folder = URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("demo-\(UUID().uuidString)", isDirectory: true)
        let store = CardioFileStore(folder: folder)
        let scheduler = DemoScheduler()
        let values = MemoryKeyValues()
        let memory = TreadmillMemory(values)
        let recording = TreadmillRecording(
            scheduler: scheduler, store: store, sources: HeartSources(watch: DemoHeart()),
            memory: memory, handoff: TreadmillHandoff(values))
        let model = TreadmillModel(
            recording: recording, cardio: CardioSync(store: store) { nil },
            scheduler: scheduler, memory: memory, central: nil)
        recording.sessionName = { TreadmillFormat.machine($0) }
        if screen == "treadmill-search" {
            model.showFound([
                FoundDevice(id: "demo", name: "FTMS Treadmill", rssi: -54, advertisesFtms: true, kinds: [.treadmill]),
                FoundDevice(id: "bike", name: "FTMS Bike", rssi: -60, advertisesFtms: true, kinds: [.bike]),
                FoundDevice(id: "other", name: "Heart sensor", rssi: -71, advertisesFtms: false),
            ])
        } else {
            drive(screen, recording, scheduler)
        }
        return model
    }

    private static func ride(_ link: DemoLink, _ scheduler: DemoScheduler) {
        for second in 1...612 {
            link.send(MachineData(
                speedMps: 7.8, totalDistanceM: second * 78 / 10, powerOutputW: 135 + second % 9,
                cadencePerMin: 82, resistanceLevel: 6))
            scheduler.advance(1000)
        }
    }

    private static func drive(_ screen: String, _ recording: TreadmillRecording, _ scheduler: DemoScheduler) {
        let link = DemoLink(screen.hasPrefix("machine") ? .bike : .treadmill)
        recording.connect(link)
        if link.kind == .bike {
            ride(link, scheduler)
            if screen == "machine-finished" { recording.stop() }
            return
        }
        func walk(_ seconds: Int) {
            for second in 1...seconds {
                link.send(speedKmh: 5.4, incline: 3, distanceM: second * 3 / 2)
                scheduler.advance(1000)
            }
        }
        link.send(speedKmh: 0, incline: 0, distanceM: 0)
        scheduler.advance(1000)
        switch screen {
        case "treadmill-countdown":
            recording.startBelt(recording.sessionName(.treadmill))
            scheduler.advance(1000)
        case "treadmill-recording", "treadmill-range":
            walk(754)
            if screen == "treadmill-range" { recording.setHolding(true) }
        case "treadmill-ending":
            let ref = SetRef(
                workoutId: "00000000-0000-0000-0000-000000000001", setId: "00000000-0000-0000-0000-000000000002")
            recording.openForSet(ref)
            walk(600)
            recording.setDone(ref)
        case "treadmill-finished":
            walk(900)
            recording.stop()
        case "treadmill-warning":
            link.demoControl.stops = false
            walk(420)
            recording.endNow()
        default:
            break
        }
    }
}
#endif
