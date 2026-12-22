// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.CardioHeader
import io.github.lifttracker.core.cardio.CardioJson
import java.io.File
import java.io.IOException

/** A saved session on this phone. */
data class LocalCardio(
    val header: CardioHeader,
    val uploaded: Boolean,
)

/**
 * One JSON file per session in [dir]. A finished session is first a draft, which the user
 * saves or discards; a `.uploaded` file beside a saved one marks that the server has it.
 */
class CardioStore(
    private val dir: File,
) {
    private val drafts = File(dir, "drafts")

    fun writeDraft(
        id: String,
        json: String,
    ) {
        drafts.mkdirs()
        // Written aside and renamed, so that a session is never read half written.
        val temp = File(drafts, "$id.tmp")
        temp.writeText(json)
        if (!temp.renameTo(File(drafts, "$id.json"))) throw IOException("Cannot write session $id")
    }

    /** The oldest session still waiting for the user's choice. */
    fun draft(): CardioHeader? = read(drafts).minByOrNull { it.startedAt }

    fun save(id: String) {
        if (!File(drafts, "$id.json").renameTo(File(dir, "$id.json"))) throw IOException("Cannot save session $id")
    }

    fun discard(id: String) {
        File(drafts, "$id.json").delete()
    }

    /** Saved sessions, newest first. */
    fun sessions(): List<LocalCardio> =
        read(dir)
            .sortedByDescending { it.startedAt }
            .map { LocalCardio(it, marker(it.id).exists()) }

    fun json(id: String): String? = File(dir, "$id.json").takeIf { it.isFile }?.readText()

    fun markUploaded(id: String) {
        if (File(dir, "$id.json").isFile) marker(id).writeText("")
    }

    fun delete(id: String) {
        File(dir, "$id.json").delete()
        marker(id).delete()
    }

    private fun marker(id: String) = File(dir, "$id.uploaded")

    /** An unreadable file is left where it is and not listed. */
    private fun read(from: File): List<CardioHeader> =
        from
            .listFiles { f -> f.isFile && f.extension == "json" }
            .orEmpty()
            .mapNotNull { file -> runCatching { CardioJson.header(file.readText()) }.getOrNull() }
}
