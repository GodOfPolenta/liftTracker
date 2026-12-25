// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The words of the watch app (Localizable.strings) and how it writes numbers.
enum Strings {
    static func text(_ key: String) -> String {
        NSLocalizedString(key, comment: "")
    }

    static func format(_ key: String, _ value: Int) -> String {
        String(format: text(key), value)
    }

    /// "1:23".
    static func clock(_ seconds: Int64) -> String {
        String(format: "%d:%02d", Int(seconds / 60), Int(seconds % 60))
    }

    /// With the decimal mark of the locale.
    static func load(_ value: Double?) -> String {
        value.map { $0.formatted(.number.grouping(.never).precision(.fractionLength(0...2))) } ?? noValue
    }

    static func reps(_ value: Int?) -> String {
        value.map { String($0) } ?? noValue
    }

    static var noValue: String { text("workout_no_value") }
}
