// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.content.ActivityNotFoundException
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The page's `saveFile`: the system's page to save a file, one file at a time. Create it with the activity:
 * it registers a result launcher.
 */
class PageFileSaver(
    private val activity: ComponentActivity,
) {
    private class Pending(
        val content: String,
        val done: (Boolean) -> Unit,
    )

    private var pending: Pending? = null

    private val picker =
        activity.registerForActivityResult(ActivityResultContracts.CreateDocument("application/json"), ::write)

    fun save(
        name: String?,
        content: String,
        done: (Boolean) -> Unit,
    ) {
        val open = pending != null
        pending = Pending(content, done)
        // With the system's page already open, only what will be written changes.
        if (open) return
        try {
            picker.launch(safeFileName(name))
        } catch (_: ActivityNotFoundException) {
            pending = null
            done(false)
        }
    }

    private fun write(uri: Uri?) {
        // Null after the activity was recreated: there is nothing left to write.
        val file = pending ?: return
        pending = null
        if (uri == null) {
            file.done(false)
            return
        }
        activity.lifecycleScope.launch {
            val written =
                withContext(Dispatchers.IO) {
                    runCatching {
                        checkNotNull(activity.contentResolver.openOutputStream(uri, "wt")).use {
                            it.write(file.content.toByteArray())
                        }
                    }.isSuccess
                }
            file.done(written)
        }
    }
}
