// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import UIKit
import WebKit

extension WebHost: WKUIDelegate {
    /// The host object of the page: only the main frame of the page shown is answered.
    func webView(
        _ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
        initiatedByFrame frame: WKFrameInfo
    ) async -> String? {
        let origin = frame.securityOrigin
        #if DEBUG
        print("trial prompt \(prompt.prefix(20)) origin=\(origin.protocol)|\(origin.host)|\(origin.port) main=\(frame.isMainFrame) wanted=\(String(describing: WebOrigin.ofPage(loaded?.url))) own=\(webView === self.webView)")
        if prompt == "lifttracker-trial" { print("trial page \(defaultText ?? "")") }
        fflush(stdout)
        #endif
        guard webView === self.webView, frame.isMainFrame, let wanted = WebOrigin.ofPage(loaded?.url),
              WebOrigin.ofFrame(scheme: origin.protocol, host: origin.host, port: origin.port) == wanted
        else { return nil }
        #if DEBUG
        if Demo.checksPhonePage, prompt == DemoPhonePage.promptName {
            print("demo \(defaultText ?? "")")
            fflush(stdout)
            return nil
        }
        #endif
        guard let call = HostCall.parse(prompt: prompt, defaultText: defaultText) else { return nil }
        return answer(call)
    }

    func webView(
        _ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo
    ) async {
        _ = await panel(message, cancel: false)
    }

    func webView(
        _ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo
    ) async -> Bool {
        await panel(message, cancel: true)
    }

    /// `window.open` and links to a new window: the page's own stay here, others open in the browser,
    /// which the navigation policy has done already.
    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if navigationAction.targetFrame == nil,
           WebOrigin.same(loaded?.url, navigationAction.request.url?.absoluteString) {
            webView.load(navigationAction.request)
        }
        return nil
    }

    private func panel(_ message: String, cancel: Bool) async -> Bool {
        guard let top = topViewController() else { return false }
        return await withCheckedContinuation { continuation in
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            if cancel {
                alert.addAction(UIAlertAction(title: L("action_cancel"), style: .cancel) { _ in
                    continuation.resume(returning: false)
                })
            }
            alert.addAction(UIAlertAction(title: L("action_ok"), style: .default) { _ in
                continuation.resume(returning: true)
            })
            top.present(alert, animated: true)
        }
    }
}
