// SPDX-License-Identifier: AGPL-3.0-or-later

/// The kinds of cardio machine (docs/cardio-machines.md). Raw values are the names in documents and calls.
public enum MachineKind: String, CaseIterable, Sendable {
    case treadmill, bike, elliptical, rower, climber
}
