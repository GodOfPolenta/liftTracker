// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The page inside the app, for use without a server (ADR 0029).
public enum PhonePage {
    public static let scheme = "lifttracker-app"
    static let host = "local"
    /// It never changes: the page's data are filed under it.
    public static let url = "\(scheme)://\(host)"
    /// The folder of the bundle that holds it.
    public static let folder = "web"
}

/// What the app answers to a request for the page inside it (docs/app-host.md, "Loading").
public enum PageRequest: Equatable, Sendable {
    /// Nothing the app has: 404.
    case missing
    /// `path` is relative to the page's folder; with `headOnly` only the headers are wanted.
    case file(path: String, mimeType: String, headOnly: Bool)

    private static let index = "index.html"
    private static let mimeTypes = [
        "css": "text/css",
        "html": "text/html",
        "js": "text/javascript",
        "json": "application/json",
        "md": "text/markdown",
        "png": "image/png",
        "svg": "image/svg+xml",
        "txt": "text/plain",
        "webmanifest": "application/manifest+json",
        "webp": "image/webp",
        "woff2": "font/woff2",
    ]

    public static func read(method: String, url: String) -> PageRequest {
        guard WebOrigin.ofPage(url) == .phonePage, method == "GET" || method == "HEAD", let path = filePath(url)
        else { return .missing }
        var type = "application/octet-stream"
        if let dot = path.lastIndex(of: "."), let known = mimeTypes[path[path.index(after: dot)...].lowercased()] {
            type = known
        }
        return .file(path: path, mimeType: type, headOnly: method == "HEAD")
    }

    /// Nil for a path that is not a plain one.
    private static func filePath(_ url: String) -> String? {
        var raw = url.dropFirst(PhonePage.url.count).prefix { $0 != "?" && $0 != "#" }
        if raw.hasPrefix("/") { raw = raw.dropFirst() }
        if raw.isEmpty { return index }
        guard let path = String(raw).removingPercentEncoding else { return nil }
        let folders = path.split(separator: "/", omittingEmptySubsequences: false)
        guard folders.allSatisfy({ !$0.isEmpty && $0 != "." && $0 != ".." }),
              path.unicodeScalars.allSatisfy({ $0 != "\\" && $0.properties.generalCategory != .control })
        else { return nil }
        return path
    }
}
