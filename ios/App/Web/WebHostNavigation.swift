// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import UIKit
import WebKit

private let externalSchemes: Set<String> = ["http", "https", "mailto", "tel"]
private let serverErrorMin = 500
/// In the page inside the app even a missing file is a fault of the app.
private let phoneErrorMin = 400
/// "Frame load interrupted": the app cancelled it itself.
private let interruptedCode = 102

extension WebHost: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async
        -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url, let loaded else { return .cancel }
        if url.scheme?.lowercased() == "about" || WebOrigin.same(loaded.url, url.absoluteString) { return .allow }
        let mainFrame = navigationAction.targetFrame?.isMainFrame ?? true
        if mainFrame, let scheme = url.scheme?.lowercased(), externalSchemes.contains(scheme) {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        return .cancel
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse) async
        -> WKNavigationResponsePolicy {
        if navigationResponse.isForMainFrame,
           let response = navigationResponse.response as? HTTPURLResponse,
           response.statusCode >= (showsPhonePage ? phoneErrorMin : serverErrorMin) {
            pageFailed("HTTP \(response.statusCode)")
            return .cancel
        }
        return .allow
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        #if DEBUG
        print("trial start"); fflush(stdout)
        #endif
        loadStarted(navigation)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        #if DEBUG
        print("trial commit \(webView.url?.absoluteString ?? "nil")"); fflush(stdout)
        #endif
        loadCommitted()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        #if DEBUG
        print("trial finish"); fflush(stdout)
        #endif
        pageReady(webView, navigation)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        container.log.error(where: "web", message: "content process terminated")
        pageGone()
        load(webView)
    }

    private func failed(_ error: Error) {
        let error = error as NSError
        #if DEBUG
        print("trial fail \(error.domain) \(error.code) \(error.localizedDescription)"); fflush(stdout)
        #endif
        if error.domain == NSURLErrorDomain && error.code == NSURLErrorCancelled { return }
        if error.domain == "WebKitErrorDomain" && error.code == interruptedCode { return }
        pageFailed(error.localizedDescription)
    }
}
