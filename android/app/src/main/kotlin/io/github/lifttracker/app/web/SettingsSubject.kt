// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

/** What of the app's settings the page asks for (docs/app-host.md, `settingsShow`). */
enum class SettingsSubject(
    /** The id the page uses; the whole page has none. */
    private val id: String?,
) {
    ALL(null),
    WATCH("watch"),
    MACHINES("machines"),
    HEALTH("health"),
    APP("app"),
    ;

    companion object {
        /** The answer of `settingsSubjects`: the same for a version of the app. */
        val ids: String = entries.mapNotNull { it.id }.joinToString(" ")

        /** Any text that is not a subject's id means the whole page. */
        fun of(text: String?): SettingsSubject = entries.firstOrNull { it.id != null && it.id == text } ?: ALL
    }
}
