// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.content.ActivityNotFoundException
import android.net.Uri
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.lifecycleScope
import io.github.lifttracker.app.R
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException

private const val KEPT_FILE = "page-save.json"

/**
 * The page's `saveFile`: the system's page to save a file, one file at a time. The content is also kept in a
 * private file, not backed up, since Android may close the app while that page is open. Create it with the
 * activity: it registers a result launcher.
 */
class PageFileSaver(
    private val activity: ComponentActivity,
) {
    private class Pending(
        val content: ByteArray,
        /** Tells the page; false when it is not there to be told. */
        val done: (SaveResult) -> Boolean,
    )

    private var pending: Pending? = null
    private val kept by lazy { File(activity.noBackupFilesDir, KEPT_FILE) }

    private val picker =
        activity.registerForActivityResult(ActivityResultContracts.CreateDocument("application/json"), ::write)

    fun save(
        name: String?,
        content: String,
        done: (SaveResult) -> Boolean,
    ) {
        val open = pending != null
        val file = Pending(content.toByteArray(), done)
        pending = file
        keep(file.content)
        // With the system's page already open, only what will be written changes.
        if (open) return
        try {
            picker.launch(safeFileName(name))
        } catch (_: ActivityNotFoundException) {
            pending = null
            finish(SaveResult.FAILED, file)
        }
    }

    private fun keep(content: ByteArray) {
        try {
            kept.writeBytes(content)
        } catch (_: IOException) {
            // No room: it is still in memory, and a partial copy must not be written later.
            kept.delete()
        }
    }

    private fun write(uri: Uri?) {
        // Null after the app was closed and reopened: the content is in the kept file.
        val file = pending
        pending = null
        if (uri == null) {
            finish(SaveResult.CLOSED, file)
            return
        }
        activity.lifecycleScope.launch {
            val saved = withContext(Dispatchers.IO) { writeTo(uri, file?.content) }
            finish(if (saved) SaveResult.SAVED else SaveResult.FAILED, file)
        }
    }

    /** Whether all of it is in the document. The document is the person's: it is never deleted. */
    private fun writeTo(
        uri: Uri,
        content: ByteArray?,
    ): Boolean =
        runCatching {
            val bytes = content ?: kept.readBytes()
            val resolver = activity.contentResolver
            checkNotNull(resolver.openOutputStream(uri, "wt")).use { it.write(bytes) }
            // Not every provider can be asked; one that cannot is taken at its word.
            val stored = runCatching { resolver.openFileDescriptor(uri, "r")?.use { it.statSize } }.getOrNull()
            isComplete(bytes.size, stored)
        }.getOrDefault(false)

    private fun finish(
        result: SaveResult,
        file: Pending?,
    ) {
        // A newer call keeps its own content there.
        if (pending == null) kept.delete()
        val told = file?.done?.invoke(result) == true
        if (!needsNotice(result, told)) return
        val message = if (result == SaveResult.SAVED) R.string.file_saved else R.string.file_not_saved
        Toast.makeText(activity, message, Toast.LENGTH_LONG).show()
    }
}
