// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app

import android.content.Context
import io.github.lifttracker.app.data.ProfileRepository
import io.github.lifttracker.app.db.LiftTrackerDatabase

/** Manual dependency container (ADR 0011): one instance per process, built lazily. */
class AppContainer(
    context: Context,
) {
    private val appContext = context.applicationContext

    val database: LiftTrackerDatabase by lazy { LiftTrackerDatabase.create(appContext) }

    val profiles: ProfileRepository by lazy {
        ProfileRepository(
            userDao = database.userDao(),
            prefs = appContext.getSharedPreferences("lifttracker", Context.MODE_PRIVATE),
        )
    }
}
