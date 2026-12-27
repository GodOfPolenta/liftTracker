// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import LiftTrackerCore

/// How the values of a cardio machine are written.
enum TreadmillFormat {
    private static let unitsKey = "unit_system"
    private static var imperial: Bool { UserDefaults.standard.string(forKey: unitsKey) == "imperial" }
    private static var metresPerUnit: Double { imperial ? 1609.344 : 1000 }

    /// What the page last said the person reads (docs/app-host.md, `units`).
    static func setUnits(_ system: String) {
        UserDefaults.standard.set(system, forKey: unitsKey)
    }

    /// Kilometres or miles, "-" without a value.
    static func distance(_ metres: Double?) -> String {
        value(imperial ? "treadmill_mi" : "treadmill_km", metres.map { $0 / metresPerUnit }, decimals: 2)
    }

    /// Kilometres or miles per hour, "-" without a value.
    static func speed(_ mps: Double?) -> String {
        value(imperial ? "treadmill_mph" : "treadmill_kmh", mps.map { $0 * 3600 / metresPerUnit })
    }

    /// Metres or feet climbed, "-" without a value.
    static func climb(_ metres: Double?) -> String {
        value(imperial ? "treadmill_ft" : "treadmill_m", metres.map { imperial ? $0 / 0.3048 : $0 }, decimals: 0)
    }

    /// Time per 500 m, as rowers read their speed; "-" when standing.
    static func pace(_ mps: Double) -> String { mps > 0 ? duration(Int64((500 / mps).rounded())) : "-" }

    static func level(_ value: Double) -> String { number(value, decimals: value == value.rounded() ? 0 : 1) }

    /// The name of a kind of machine; nil when it is not known yet.
    static func machine(_ kind: MachineKind?) -> String {
        switch kind {
        case nil: L("machine_any")
        case .treadmill: L("treadmill_record_title")
        case .bike: L("machine_bike")
        case .elliptical: L("machine_elliptical")
        case .rower: L("machine_rower")
        case .climber: L("machine_climber")
        }
    }

    static func badge(_ device: FoundDevice) -> String? {
        if let kind = device.kinds.first { return machine(kind) }
        if device.advertisesFtms { return L("treadmill_ftms_badge") }
        return device.advertisesSensor ? L("machine_sensor_badge") : nil
    }

    static func number(_ value: Double, decimals: Int) -> String {
        String(format: "%.\(decimals)f", locale: Locale.current, value)
    }

    /// The pattern of `key` with the value, "-" without one.
    static func value(_ key: String, _ value: Double?, decimals: Int = 1) -> String {
        guard let value else { return "-" }
        return L(key, number(value, decimals: decimals))
    }

    /// "05:07" below one hour, "1:05:07" from one hour on.
    static func duration(_ seconds: Int64) -> String {
        let s = max(seconds, 0)
        let (hours, minutes, rest) = (s / 3600, s % 3600 / 60, s % 60)
        return hours > 0
            ? String(format: "%d:%02d:%02d", Int(hours), Int(minutes), Int(rest))
            : String(format: "%02d:%02d", Int(minutes), Int(rest))
    }

    static func notice(_ notice: TreadmillNotice, _ kind: MachineKind?) -> String {
        let treadmill = kind == .treadmill
        return switch notice {
        case .connectionFailed: L(treadmill ? "treadmill_n_failed" : "machine_n_failed")
        case .disconnected: L(treadmill ? "treadmill_n_disc" : "machine_n_disc")
        case .linkLost: L("treadmill_n_lost")
        case .nothingRecorded: L(treadmill ? "treadmill_n_nothing" : "machine_n_nothing")
        case .notSaved: L("treadmill_n_notsaved")
        case .stopFailed: L("treadmill_n_stop_failed")
        case .startFailed: L("treadmill_n_start_failed")
        }
    }

    static func uploadError(_ error: CardioUploadError) -> String {
        switch error {
        case .unreachable: L("upload_error_unreachable")
        case .server: L("upload_error_server")
        case .unauthorized: L("upload_error_unauthorized")
        case .rejected: L("upload_error_rejected")
        }
    }

    static func source(_ source: HeartSource, _ kind: MachineKind?) -> String {
        switch source {
        case .watch: L("treadmill_source_watch")
        case .strap: L("treadmill_source_strap")
        case .machine: L(kind == .treadmill ? "treadmill_source_machine" : "machine_source")
        }
    }

    /// What the control is doing, or why it is off.
    static func rangeSentence(_ control: RangeState, recording: Bool) -> String {
        switch control.status {
        case .off: offSentence(control.offReason, recording: recording)
        case .holding: L("treadmill_range_holding")
        case .raising: L("treadmill_range_raising")
        case .lowering: L("treadmill_range_lowering")
        case .waitingHeartRate: L("treadmill_range_no_heart")
        case .waitingIncline: L("treadmill_range_no_incline")
        case .beltStill: L("treadmill_range_still")
        case .heartRateFell: L("treadmill_range_heart_fell")
        case .heartRateTooLow: L("treadmill_range_heart_low")
        }
    }

    private static func offSentence(_ reason: InclineOff?, recording: Bool) -> String {
        switch reason {
        case .manualChange: L("treadmill_off_manual")
        case .commandFailed: L("treadmill_off_failed")
        case .linkLost: L("treadmill_off_link")
        case .sessionEnded: L("treadmill_off_ended")
        case nil: recording ? L("treadmill_range_off") : L("treadmill_range_later")
        }
    }
}
