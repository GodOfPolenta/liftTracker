// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PageChromeTest {
    @Test
    fun `a page has no tabs until it says so`() {
        val chrome = PageChrome()
        assertFalse(chrome.hasTabs)
        chrome.ownTabs()
        assertTrue(chrome.hasTabs)
    }

    @Test
    fun `another page, a failure or no page bring the app's bar back`() {
        val chrome = PageChrome()
        chrome.ownTabs()
        chrome.settingsOpen()
        chrome.serverOpen()
        chrome.pageGone()
        assertFalse(chrome.hasTabs)
        assertNull(chrome.settingsRequested)
        assertFalse(chrome.serverRequested)
    }

    @Test
    fun `a request for the settings lasts until they are shown`() {
        val chrome = PageChrome()
        chrome.settingsOpen()
        assertEquals(SettingsSubject.ALL, chrome.settingsRequested)
        chrome.settingsShown()
        assertNull(chrome.settingsRequested)
    }

    @Test
    fun `the page can ask for one subject of the settings`() {
        val chrome = PageChrome()
        chrome.settingsShow("machines")
        assertEquals(SettingsSubject.MACHINES, chrome.settingsRequested)
        chrome.pageGone()
        assertNull(chrome.settingsRequested)
    }

    @Test
    fun `the subjects are those of the contract, each opening its own`() {
        assertEquals("watch machines health app", SettingsSubject.ids)
        assertEquals(
            listOf(SettingsSubject.WATCH, SettingsSubject.MACHINES, SettingsSubject.HEALTH, SettingsSubject.APP),
            SettingsSubject.ids.split(" ").map(SettingsSubject::of),
        )
    }

    @Test
    fun `any other text asks for the whole page`() {
        listOf(null, "", "server", "all", "Watch", "watch app").forEach {
            assertEquals(SettingsSubject.ALL, SettingsSubject.of(it))
        }
    }

    @Test
    fun `a request for the server screen lasts until it is shown`() {
        val chrome = PageChrome()
        chrome.serverOpen()
        assertTrue(chrome.serverRequested)
        assertNull(chrome.settingsRequested)
        chrome.serverShown()
        assertFalse(chrome.serverRequested)
    }

    @Test
    fun `the bar is hidden only on the web tab of a page with tabs`() {
        assertFalse(showsBottomBar(serverConfigured = true, webTabSelected = true, pageHasTabs = true))
        assertTrue(showsBottomBar(serverConfigured = false, webTabSelected = true, pageHasTabs = true))
        assertTrue(showsBottomBar(serverConfigured = true, webTabSelected = false, pageHasTabs = true))
        assertTrue(showsBottomBar(serverConfigured = true, webTabSelected = true, pageHasTabs = false))
    }
}
