// SPDX-License-Identifier: AGPL-3.0-or-later
import CoreMotion
import Foundation
import LiftTrackerCore

/// The accelerometer for the speed of the pushes (docs/push-speed.md). With the wrist down it goes on only while a
/// workout session runs. Samples stay off the main thread: watchOS suspends an app that works too much.
@MainActor
final class MotionSensor: WatchMotionSensing {
    private let recorder = PushRecorder()
    private let reader: MotionReader
    private let testMode: TestMode

    init(testMode: TestMode, log: TestModeLog) {
        self.testMode = testMode
        reader = MotionReader(recorder: recorder, testMode: testMode, log: log)
    }

    func start() -> Bool {
        guard reader.isAvailable else { return false }
        recorder.start()
        // The rotation is only for the file of the test mode.
        reader.start(gyroscope: testMode.enabled)
        return true
    }

    func stop() {
        reader.stop()
        recorder.stop()
        testMode.log?.motionStop()
    }

    func clear() { recorder.clear() }

    func pushes(reps: Int) -> [WatchPush] {
        recorder.pushes(reps: reps, nowMs: Int64(Date().timeIntervalSince1970 * 1000),
                        nowNs: Int64(clock_gettime_nsec_np(CLOCK_MONOTONIC)))
    }

    func takeSamples() -> Int { recorder.takeSamples() }
}

/// Core Motion and its queue. Started and stopped on the main thread.
private final class MotionReader: @unchecked Sendable {
    private static let interval = 1.0 / 50

    /// One for the whole app, as Apple asks.
    private let manager = CMMotionManager()
    private let queue = OperationQueue()
    private let recorder: PushRecorder
    private let testMode: TestMode
    private let log: TestModeLog

    init(recorder: PushRecorder, testMode: TestMode, log: TestModeLog) {
        self.recorder = recorder
        self.testMode = testMode
        self.log = log
        queue.maxConcurrentOperationCount = 1
        queue.qualityOfService = .userInitiated
    }

    var isAvailable: Bool { manager.isAccelerometerAvailable }

    func start(gyroscope: Bool) {
        if gyroscope && manager.isGyroAvailable {
            manager.gyroUpdateInterval = Self.interval
            manager.startGyroUpdates()
        }
        manager.accelerometerUpdateInterval = Self.interval
        manager.startAccelerometerUpdates(to: queue) { @Sendable [weak self] data, error in
            self?.received(data, error)
        }
    }

    func stop() {
        manager.stopAccelerometerUpdates()
        manager.stopGyroUpdates()
        queue.cancelAllOperations()
        // A row written after this would open a new file.
        queue.waitUntilAllOperationsAreFinished()
    }

    private func received(_ data: CMAccelerometerData?, _ error: Error?) {
        if let error { log.error(where: "coremotion", message: error.localizedDescription) }
        guard let data else { return }
        // Core Motion's clock stands still while the watch sleeps, the one of the app and of the log does not.
        let asleep = Int64(clock_gettime_nsec_np(CLOCK_MONOTONIC)) - Int64(clock_gettime_nsec_np(CLOCK_UPTIME_RAW))
        let ns = Int64(data.timestamp * 1e9) + asleep
        let a = data.acceleration
        recorder.add(ns: ns, x: a.x, y: a.y, z: a.z)
        guard let file = testMode.log else { return }
        let gyro = manager.gyroData
        let r = gyro?.rotationRate
        let g = PushRecorder.standardGravity
        file.motion(ns: ns, gyroNs: gyro.map { Int64($0.timestamp * 1e9) + asleep } ?? 0,
                    values: [a.x * g, a.y * g, a.z * g, r?.x ?? 0, r?.y ?? 0, r?.z ?? 0])
    }
}
