// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * The second copy of the data of the page inside the app (`copyKeep` and `copyRead`, docs/app-host.md), in one
 * private file. All work is done in order on one thread of its own, so there is one instance for the app.
 */
class PageCopy(
    private val file: File,
) {
    private val worker = Executors.newSingleThreadExecutor()
    private val unfinished = File(file.path + ".tmp")

    /** Puts [text] in place of the copy before, without waiting; an empty text deletes the copy. */
    fun keep(text: String) {
        worker.execute { if (text.isEmpty()) delete() else write(text) }
    }

    /** The text last kept, or ""; it waits for the writes asked before, so not for the main thread. */
    fun read(): String = worker.submit(Callable { stored() }).get()

    private fun delete() {
        unfinished.delete()
        file.delete()
    }

    /** Whole or not at all: on any failure the copy before stays. */
    private fun write(text: String) {
        try {
            FileOutputStream(unfinished).use {
                it.write(text.toByteArray())
                it.fd.sync()
            }
            if (!unfinished.renameTo(file)) unfinished.delete()
        } catch (_: IOException) {
            unfinished.delete()
        }
    }

    private fun stored(): String =
        try {
            if (file.isFile) file.readText() else ""
        } catch (_: IOException) {
            ""
        }
}
