// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.watch

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.wear.remote.interactions.RemoteActivityHelper
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.Wearable
import io.github.lifttracker.core.testlog.TestLog
import io.github.lifttracker.core.watch.WatchOpening
import kotlinx.serialization.json.put
import java.util.concurrent.ExecutionException

private const val KEY_ASKED = "asked_workout"

/**
 * Opens the workout screen of the watch app from the phone, through Google Play services: Wear OS does not let the
 * watch app do it by itself (docs/adr/0040). Only the request to open goes this way, the workout goes over [WatchLink].
 * Without Google Play services, or without the watch app, nothing happens.
 */
class WatchOpener(
    context: Context,
    private val testLog: () -> TestLog?,
) {
    private val context = context.applicationContext
    private val prefs = this.context.getSharedPreferences("lifttracker_watch_opener", Context.MODE_PRIVATE)

    /** Opens it once per workout, also when the app was closed in between. */
    fun onSnapshot(snapshot: String) {
        val workout = workoutToOpen(snapshot)
        if (!WatchOpening.shouldAsk(workout, prefs.getString(KEY_ASKED, null))) return
        prefs.edit { putString(KEY_ASKED, workout) }
        open()
    }

    private fun open() {
        // Only watches with our app: another one would show an error.
        Wearable
            .getCapabilityClient(context)
            .getCapability(WatchOpening.CAPABILITY, CapabilityClient.FILTER_REACHABLE)
            .addOnSuccessListener { found ->
                if (found.nodes.isEmpty()) log("no watch app")
                found.nodes.forEach { openOn(it.id) }
            }.addOnFailureListener { log(it.toString()) }
    }

    private fun openOn(node: String) {
        val screen =
            Intent(Intent.ACTION_VIEW, Uri.parse(WatchOpening.ADDRESS))
                .addCategory(Intent.CATEGORY_BROWSABLE)
        val sent = RemoteActivityHelper(context).startRemoteActivity(screen, node)
        sent.addListener(
            {
                try {
                    sent.get()
                    log("sent")
                } catch (e: ExecutionException) {
                    log(e.cause.toString())
                }
            },
            ContextCompat.getMainExecutor(context),
        )
    }

    private fun log(result: String) {
        testLog()?.event("open_watch") { put("result", result) }
    }
}
