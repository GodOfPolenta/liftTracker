// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// What the page shown says about the app around it (docs/app-host.md, "One set of tabs").
public struct PageChrome: Equatable, Sendable {
    /// The page called `ownTabs`: it has the only tabs.
    public private(set) var hasTabs = false
    /// Set by `settingsOpen` until the app's settings are shown.
    public private(set) var settingsRequested = false

    public init() {}

    public mutating func ownTabs() { hasTabs = true }

    public mutating func settingsOpen() { settingsRequested = true }

    public mutating func settingsShown() { settingsRequested = false }

    /// Another page is loading, loading failed, or there is no page any more.
    public mutating func pageGone() {
        hasTabs = false
        settingsRequested = false
    }

    /// The app keeps its bottom bar unless the page on screen has tabs of its own.
    public static func showsBottomBar(serverConfigured: Bool, webTabSelected: Bool, pageHasTabs: Bool) -> Bool {
        !(serverConfigured && webTabSelected && pageHasTabs)
    }
}
