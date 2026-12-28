// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
@testable import LiftTrackerCore
import Testing

struct SavedPageTests {
    private let server = "https://gym.example.org:8001"
    private let html = """
    <html><head><link rel="icon" href="/app-icon-48.png">
    <script type="module" crossorigin src="/assets/index-Ab_1-c.js"></script>
    <link rel="stylesheet" crossorigin href="/assets/index-x.css"></head><body><div id="root"></div></body></html>
    """
    private let files = [
        "/assets/index-Ab_1-c.js": "const p=[`/assets/man-1.webp`];const s='</script><!--';const gone='/assets/gone-2.png'",
        "/assets/index-x.css": "@font-face{src:url(/assets/font-9.woff2)}",
        "/assets/man-1.webp": "man",
        "/assets/font-9.woff2": "font",
    ]

    private func make(without missing: String = "") async -> SavedPage? {
        await SavedPage.make(server: server, html: html) { path in
            path == missing ? nil : self.files[path].map { Data($0.utf8) }
        }
    }

    @Test func putsEverythingInOneFile() async throws {
        let made = await make()
        let page = try #require(made)
        #expect(page.script == "/assets/index-Ab_1-c.js")
        let answer = page.answer(nonce: "n1")
        let text = String(decoding: answer.body, as: UTF8.self)
        #expect(text.contains("<script type=\"module\" nonce=\"n1\" data-src=\"/assets/index-Ab_1-c.js\">"))
        #expect(text.contains("`data:image/webp;base64,\(Data("man".utf8).base64EncodedString())`"))
        #expect(text.contains("url(data:font/woff2;base64,\(Data("font".utf8).base64EncodedString()))"))
        #expect(text.contains(#"'\x3C/script>\x3C!--'"#))
        #expect(text.components(separatedBy: "</script>").count == 2)
        #expect(text.contains("/assets/gone-2.png"), "a missing picture stays as it was")
        #expect(!text.contains("href=\"/assets/"))
        #expect(answer.headers["Content-Length"] == String(answer.body.count))
        #expect(answer.headers["Content-Security-Policy"]?.contains("script-src 'self' 'nonce-n1'") == true)
    }

    @Test func needsScriptAndStyle() async {
        let noScript = await make(without: "/assets/index-Ab_1-c.js")
        let noStyle = await make(without: "/assets/index-x.css")
        #expect(noScript == nil)
        #expect(noStyle == nil)
        #expect(SavedPage.script(of: "<html><script src=\"https://example.org/x.js\"></script></html>") == nil)
    }

    @Test func isKeptForItsServerOnly() async throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = SavedPageStore(folder: folder)
        #expect(store.read(server: server) == nil)
        let made = await make()
        let page = try #require(made)
        try store.keep(page)
        #expect(store.read(server: server) == page)
        #expect(store.read(server: "http://192.168.1.10:8000") == nil)
    }

    @Test func asksOnlyWhenChangesWouldStayBehind() {
        let old = "http://192.168.1.10:8000"
        #expect(asksBeforeMoving(from: old, to: server, unsent: 2))
        #expect(asksBeforeMoving(from: old, to: nil, unsent: 1))
        #expect(!asksBeforeMoving(from: old, to: server, unsent: 0))
        #expect(!asksBeforeMoving(from: old, to: old + "/", unsent: 2))
        #expect(!asksBeforeMoving(from: nil, to: server, unsent: 2))
    }

    @Test func countBelongsToTheAddress() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = ServerSettingsStore(folder: folder)
        try store.keepUnsent(4)
        #expect(store.unsent == 0, "no server, nothing to send")
        try store.save(url: server, token: "a")
        try store.keepUnsent(4)
        try store.save(url: server, token: "b")
        #expect(store.unsent == 4)
        try store.save(url: "http://192.168.1.10:8000", token: "b")
        #expect(store.unsent == 0)
        try store.keepUnsent(1)
        store.clear()
        #expect(store.unsent == 0)
    }
}
