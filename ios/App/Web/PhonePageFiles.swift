// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import LiftTrackerCore
import WebKit

/// Answers the requests of the page inside the app from the bundle (docs/app-host.md, "Loading"): nothing goes to the network.
@MainActor
final class PhonePageFiles: NSObject, WKURLSchemeHandler {
    private nonisolated static let folder = Bundle.main.bundleURL
        .appendingPathComponent(PhonePage.folder, isDirectory: true)

    /// False for an app built without the page (scripts/page.sh).
    nonisolated static var isInside: Bool {
        FileManager.default.fileExists(atPath: folder.appendingPathComponent("index.html").path)
    }

    /// The whole answer is given here, in one go: when WebKit can call `stop`, nothing is left that would talk to a
    /// stopped task, which raises an exception.
    func webView(_ webView: WKWebView, start urlSchemeTask: any WKURLSchemeTask) {
        let request = urlSchemeTask.request
        guard let url = request.url else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }
        let wanted = PageRequest.read(method: request.httpMethod ?? "GET", url: url.absoluteString)
        var status = 404
        var type = "text/plain"
        var length = 0
        var body = Data()
        if case let .file(path, mimeType, headOnly) = wanted,
           let content = try? Data(contentsOf: Self.folder.appendingPathComponent(path)) {
            status = 200
            type = mimeType
            length = content.count
            if !headOnly { body = content }
        }
        if type.hasPrefix("text/") { type += "; charset=utf-8" }
        let headers = ["Content-Type": type, "Content-Length": String(length), "Cache-Control": "no-cache"]
        guard let response = HTTPURLResponse(
            url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)
        else {
            urlSchemeTask.didFailWithError(URLError(.badServerResponse))
            return
        }
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(body)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: any WKURLSchemeTask) {}
}
