// SPDX-License-Identifier: AGPL-3.0-or-later

/// A part of the app's settings that the page shows among its own (docs/app-host.md, `settingsSubjects`).
public enum SettingsSubject: String, CaseIterable, Sendable {
    case watch, machines, health, app

    /// What the page reads: always the same for a version of the app.
    public static let ids = allCases.map(\.rawValue).joined(separator: " ")
}
