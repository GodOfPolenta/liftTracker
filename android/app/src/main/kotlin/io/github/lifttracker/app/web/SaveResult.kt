// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

/** How a `saveFile` of the page ended (docs/app-host.md). */
enum class SaveResult(
    val code: String,
) {
    SAVED("saved"),

    /** The person chose no file. */
    CLOSED("closed"),

    /** The file is missing or incomplete. */
    FAILED("failed"),
}

fun savedScript(result: SaveResult) = "window.LiftTrackerFiles && window.LiftTrackerFiles.saved('${result.code}')"

/** The app says it itself when no page is waiting, as after it was closed and reopened, and on every failure. */
fun needsNotice(
    result: SaveResult,
    pageTold: Boolean,
): Boolean = !pageTold || result == SaveResult.FAILED

/** [stored] is the size the system reports for the document: null or negative when it cannot tell. */
fun isComplete(
    written: Int,
    stored: Long?,
): Boolean = stored == null || stored < 0 || stored >= written
