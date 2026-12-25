// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The backend rejects a whole request for one invalid record (docs/api.md), so what a health store holds is
/// cleaned before it is sent: otherwise one odd reading would block every later sync.
public enum HealthRules {
    private static let sourceMax = 200
    private static let bpmRange = 20...260

    /// The record in an acceptable form, or nil when it cannot be sent.
    public static func sanitize(_ record: HealthRecord) -> HealthRecord? {
        if let end = record.endAt, end.date < record.startAt.date { return nil }
        guard let data = sanitize(record.data),
              record.id.wholeMatch(of: #/[A-Za-z0-9._:-]{1,128}/#) != nil
        else { return nil }
        var clean = record
        // The server counts code points.
        clean.source = record.source.flatMap { source in
            source.isEmpty ? nil : String(String.UnicodeScalarView(source.unicodeScalars.prefix(sourceMax)))
        }
        clean.data = data
        return clean
    }

    private static func sanitize(_ data: HealthData) -> HealthData? {
        switch data {
        case .value(let value):
            return isAmount(value) ? data : nil
        case .count(let value):
            return value >= 0 ? data : nil
        case .heartRate(let samples):
            let kept = samples.filter { bpmRange.contains($0.bpm) }
            return kept.isEmpty ? nil : .heartRate(kept)
        case .sleep:
            return data
        case .exercise(var exercise):
            guard exercise.exerciseType.wholeMatch(of: #/[a-z0-9_]{1,64}/#) != nil else { return nil }
            func amount(_ value: Double?) -> Double? { value.flatMap { isAmount($0) ? $0 : nil } }
            exercise.distanceM = amount(exercise.distanceM)
            exercise.activeKcal = amount(exercise.activeKcal)
            exercise.totalKcal = amount(exercise.totalKcal)
            exercise.elevationGainM = amount(exercise.elevationGainM)
            exercise.maxSpeedMps = amount(exercise.maxSpeedMps)
            exercise.steps = exercise.steps.flatMap { $0 >= 0 ? $0 : nil }
            return .exercise(exercise)
        }
    }

    private static func isAmount(_ value: Double) -> Bool { value.isFinite && value >= 0 }
}
