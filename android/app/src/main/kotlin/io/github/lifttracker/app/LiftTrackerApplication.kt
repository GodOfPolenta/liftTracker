// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app

import android.app.Application

class LiftTrackerApplication : Application() {
    val container: AppContainer by lazy { AppContainer(this) }

    override fun onCreate() {
        super.onCreate()
        // With the test mode on, its log starts with the app.
        container.testMode
        // With the Garmin option on, the watch can ask from the start, and its service starts if Android allows.
        container.garmin
    }
}
