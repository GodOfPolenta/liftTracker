// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The server's page in one file, to open it with the server out of reach (docs/ios.md). It holds no personal data.
public struct SavedPage: Codable, Equatable, Sendable {
    /// The address it came from: it is shown only under that one.
    public let server: String
    /// The page's script, which has another name in every version.
    public let script: String
    let html: String

    private static let nonceMark = "LIFTTRACKER-NONCE"

    /// The script and the style a page starts from.
    struct Parts: Equatable {
        let script: String
        let style: String
        let scriptTag: Range<String.Index>
        let styleTag: Range<String.Index>
    }

    /// Nil for a page that is not the web app's.
    static func parts(of html: String) -> Parts? {
        guard let script = html.firstMatch(of: #/<script\b[^>]*\bsrc="(/assets/[\w.-]+\.js)"[^>]*></script>/#),
              let style = html.firstMatch(of: #/<link\b[^>]*\bhref="(/assets/[\w.-]+\.css)"[^>]*>/#)
        else { return nil }
        return Parts(
            script: String(script.output.1), style: String(style.output.1),
            scriptTag: script.range, styleTag: style.range)
    }

    /// The name of the script of a page; nil when it is not the web app's.
    public static func script(of html: String) -> String? { parts(of: html)?.script }

    /// Reads the page and what it needs. `read` gives a file of the server, or nil. Nil when a part is missing.
    public static func make(server: String, html: String, read: (String) async -> Data?) async -> SavedPage? {
        guard let parts = parts(of: html), let scriptData = await read(parts.script),
              let styleData = await read(parts.style)
        else { return nil }
        var code = String(decoding: scriptData, as: UTF8.self)
        var look = String(decoding: styleData, as: UTF8.self)
        var pictures = Set<String>()
        for text in [code, look] {
            for match in text.matches(of: #//assets/[\w.-]+\.(?:webp|png|svg|woff2)/#) { pictures.insert(String(match.output)) }
        }
        for path in pictures.sorted() {
            // A picture less is no reason to have no page.
            guard let data = await read(path) else { continue }
            let inside = "data:\(mimeType(path));base64,\(data.base64EncodedString())"
            code = code.replacingOccurrences(of: path, with: inside)
            look = look.replacingOccurrences(of: path, with: inside)
        }
        // Nothing in the script may look like the end of its tag. In strings and patterns \x3C is the same character.
        code = code.replacingOccurrences(of: "</script", with: "\\x3C/script", options: .caseInsensitive)
            .replacingOccurrences(of: "<!--", with: "\\x3C!--")
        look = look.replacingOccurrences(of: "</style", with: "\\3C /style", options: .caseInsensitive)
        // `data-src` is what the page compares with the server's to find a newer version.
        let tags = [
            (parts.scriptTag, "<script type=\"module\" nonce=\"\(nonceMark)\" data-src=\"\(parts.script)\">\(code)</script>"),
            (parts.styleTag, "<style nonce=\"\(nonceMark)\">\(look)</style>"),
        ]
        var page = html
        // From the end, so that the other place stays right.
        for (range, tag) in tags.sorted(by: { $0.0.lowerBound > $1.0.lowerBound }) { page.replaceSubrange(range, with: tag) }
        return SavedPage(server: server, script: parts.script, html: page)
    }

    /// The page and its headers. `nonce` is new at every use.
    public func answer(nonce: String) -> (body: Data, headers: [String: String]) {
        let policy = [
            "default-src 'self'", "script-src 'self' 'nonce-\(nonce)'", "style-src 'self' 'nonce-\(nonce)'",
            "font-src 'self' data:", "img-src 'self' blob: data:", "media-src 'self' blob:", "connect-src 'self'",
            "worker-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'",
        ].joined(separator: "; ")
        let body = Data(html.replacingOccurrences(of: Self.nonceMark, with: nonce).utf8)
        return (body, [
            "Content-Type": "text/html; charset=utf-8",
            "Content-Length": String(body.count),
            "Content-Security-Policy": policy,
            "Cache-Control": "no-store",
        ])
    }

    private static func mimeType(_ path: String) -> String {
        switch path.split(separator: ".").last {
        case "webp": "image/webp"
        case "png": "image/png"
        case "svg": "image/svg+xml"
        default: "font/woff2"
        }
    }
}

/// The one saved page, in a private file of the app.
public struct SavedPageStore: Sendable {
    private let file: URL

    public init(folder: URL) {
        file = folder.appendingPathComponent("server-page.json")
    }

    public func keep(_ page: SavedPage) throws {
        try PrivateFile.write(JSONEncoder().encode(page), to: file)
    }

    /// The page of that server; nil when there is none.
    public func read(server: String) -> SavedPage? {
        guard let data = try? Data(contentsOf: file),
              let page = try? JSONDecoder().decode(SavedPage.self, from: data),
              page.server == server
        else { return nil }
        return page
    }
}

/// Whether changes that only this phone has would be left behind (docs/app-host.md, `unsent`).
public func asksBeforeMoving(from saved: String?, to address: String?, unsent: Int) -> Bool {
    guard unsent > 0, let saved else { return false }
    return !WebOrigin.same(saved, address)
}
