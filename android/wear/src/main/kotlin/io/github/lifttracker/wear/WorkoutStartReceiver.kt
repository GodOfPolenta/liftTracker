// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** After a restart of the watch or an update of the app: waits for the phone again. */
class WorkoutStartReceiver : BroadcastReceiver() {
    override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        val wanted = intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED
        if (!wanted || !nearbyDevicesAllowed(context)) return
        val store = WorkoutStore(context)
        if (!store.openWithWorkout || !store.opened) return
        try {
            WorkoutService.startWaiting(context)
        } catch (_: IllegalStateException) {
            // ForegroundServiceStartNotAllowedException: the next opening of the app starts it.
        } catch (_: SecurityException) {
            // The same.
        }
    }
}
