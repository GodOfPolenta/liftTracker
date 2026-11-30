// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app

import android.app.Application

class LiftTrackerApplication : Application() {
    val container: AppContainer by lazy { AppContainer(this) }
}
