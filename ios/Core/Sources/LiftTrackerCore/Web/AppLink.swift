// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The kinds of `lifttracker://<kind>/<data>` link that open a page (docs/app-host.md).
private let linkKinds = ["routine", "coach", "join"]

/// The page's hash path for a link, or nil for anything that is not exactly such a link.
public func linkPath(_ link: String) -> String? {
    let scheme = "lifttracker://"
    guard link.hasPrefix(scheme) else { return nil }
    let parts = link.dropFirst(scheme.count).split(separator: "/", maxSplits: 1, omittingEmptySubsequences: false)
    guard parts.count == 2, linkKinds.contains(String(parts[0])),
          (8 ... 60_000).contains(parts[1].utf8.count),
          parts[1].wholeMatch(of: #/[A-Za-z0-9_\-]+/#) != nil
    else { return nil }
    return "/\(parts[0])/\(parts[1])"
}

/// Moves the page without loading it again.
public func openLinkScript(_ path: String) -> String {
    "location.hash = \(literal(path)); true"
}

/// Text the page asks to share: not empty, and no longer than a link of a routine can be.
public func isShareable(_ text: String) -> Bool {
    text.utf8.count <= 64 * 1024 && !text.allSatisfy(\.isWhitespace)
}
