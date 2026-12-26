// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct PageChromeTests {
    @Test func aPageHasNoTabsUntilItSaysSo() {
        var chrome = PageChrome()
        #expect(!chrome.hasTabs)
        chrome.ownTabs()
        #expect(chrome.hasTabs)
    }

    @Test func anotherPageAFailureOrNoPageBringTheAppsBarBack() {
        var chrome = PageChrome()
        chrome.ownTabs()
        chrome.settingsOpen()
        chrome.pageGone()
        #expect(!chrome.hasTabs)
        #expect(!chrome.settingsRequested)
    }

    @Test func aRequestForTheSettingsLastsUntilTheyAreShown() {
        var chrome = PageChrome()
        chrome.settingsOpen()
        #expect(chrome.settingsRequested)
        chrome.settingsShown()
        #expect(!chrome.settingsRequested)
    }

    @Test func theBarIsHiddenOnlyOnTheWebTabOfAPageWithTabs() {
        #expect(!PageChrome.showsBottomBar(serverConfigured: true, webTabSelected: true, pageHasTabs: true))
        #expect(PageChrome.showsBottomBar(serverConfigured: false, webTabSelected: true, pageHasTabs: true))
        #expect(PageChrome.showsBottomBar(serverConfigured: true, webTabSelected: false, pageHasTabs: true))
        #expect(PageChrome.showsBottomBar(serverConfigured: true, webTabSelected: true, pageHasTabs: false))
    }
}
