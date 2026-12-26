// SPDX-License-Identifier: AGPL-3.0-or-later
import AudioToolbox

/// The sound and vibration the app makes itself while it is in front, when no notification makes them.
enum InAppSignal {
    private static let alertSound: SystemSoundID = 1005

    static func ring() {
        AudioServicesPlayAlertSound(alertSound)
    }
}
