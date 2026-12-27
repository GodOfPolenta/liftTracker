// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI
import WebKit

/// The web app of the configured server, or the one inside the app, over the whole screen.
struct WebScreen: View {
    @ObservedObject var host: WebHost
    let router: AppRouter

    var body: some View {
        Group {
            if host.failed {
                WebErrorView(
                    text: L(host.showsPhonePage ? "web_error_phone" : "web_error"),
                    retry: { host.retry() }, settings: { router.show(.settings) })
            } else {
                page
            }
        }
        .background(Palette.background.ignoresSafeArea())
        .onAppear { host.open() }
    }

    /// As on Android, a page without tabs of its own keeps a bar that leads to the app's settings.
    private var page: some View {
        let bar = PageChrome.showsBottomBar(
            serverConfigured: true, webTabSelected: true, pageHasTabs: host.chrome.hasTabs)
        return VStack(spacing: 0) {
            WebContainer(webView: host.webView)
                .ignoresSafeArea(.container, edges: bar ? [.top, .horizontal] : .all)
            if bar {
                Divider().overlay(Palette.line)
                TextAction(L("settings_title")) { router.show(.settings) }
                    .frame(maxWidth: .infinity)
            }
        }
    }
}

struct WebErrorView: View {
    let text: String
    let retry: () -> Void
    let settings: () -> Void

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                Text(text)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                PrimaryButton(L("web_retry"), action: retry)
                TextAction(L("settings_title"), action: settings)
            }
            .padding(32)
            .frame(maxWidth: .infinity)
            .containerRelativeFrame(.vertical, alignment: .center)
        }
    }
}

/// Shows the host's web view, which outlives this view.
private struct WebContainer: UIViewRepresentable {
    let webView: WKWebView?

    func makeUIView(context: Context) -> UIView {
        UIView()
    }

    func updateUIView(_ container: UIView, context: Context) {
        for view in container.subviews where view !== webView { view.removeFromSuperview() }
        guard let webView, webView.superview !== container else { return }
        webView.frame = container.bounds
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        container.addSubview(webView)
    }
}
