// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/** What the page shown says about the app around it (docs/app-host.md, "One set of tabs"). */
class PageChrome {
    /** The page called `ownTabs`: it has the only tabs. */
    var hasTabs by mutableStateOf(false)
        private set

    /** Set by `settingsOpen` and `settingsShow` until what they ask for is shown. */
    var settingsRequested by mutableStateOf<SettingsSubject?>(null)
        private set

    /** Set by `serverOpen` until the server screen is shown. */
    var serverRequested by mutableStateOf(false)
        private set

    fun ownTabs() {
        hasTabs = true
    }

    fun settingsOpen() {
        settingsRequested = SettingsSubject.ALL
    }

    fun settingsShow(subject: String?) {
        settingsRequested = SettingsSubject.of(subject)
    }

    fun settingsShown() {
        settingsRequested = null
    }

    fun serverOpen() {
        serverRequested = true
    }

    fun serverShown() {
        serverRequested = false
    }

    /** Another page is loading, loading failed, or there is no page any more. */
    fun pageGone() {
        hasTabs = false
        settingsRequested = null
        serverRequested = false
    }
}

/** The app keeps its bottom bar unless the page on screen has tabs of its own. */
fun showsBottomBar(
    serverConfigured: Boolean,
    webTabSelected: Boolean,
    pageHasTabs: Boolean,
): Boolean = !(serverConfigured && webTabSelected && pageHasTabs)
