// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI
import UIKit
import WebKit

/// The web view with the web app (docs/app-host.md). It belongs to the app and not to a screen, so that a
/// workout in progress is not loaded again. Another server or token gets a new one, with a new history.
@MainActor
final class WebHost: NSObject, ObservableObject {
    private static let treadmillChangedScript =
        "window.LiftTrackerTreadmill && window.LiftTrackerTreadmill.changed && window.LiftTrackerTreadmill.changed(); true"

    @Published private(set) var webView: WKWebView?
    @Published private(set) var failed = false
    /// The page's own tabs and its request for the app's settings.
    @Published private(set) var chrome = PageChrome()

    unowned let container: AppContainer
    private(set) var loaded: ServerConfig?

    init(container: AppContainer) {
        self.container = container
        super.init()
    }

    /// Loads the configured server's page; does nothing when it is already there.
    func open() {
        guard let config = container.settings.config else {
            close()
            return
        }
        if webView != nil && loaded == config { return }
        // Another server: the workout of the page before has no page any more.
        if let loaded, !WebOrigin.same(loaded.url, config.url) { container.phone.link.forgetSnapshot() }
        discard()
        loaded = config
        let view = makeWebView()
        webView = view
        load(view)
    }

    /// The server was removed: no page and no rest of it remain.
    func close() {
        // Also without a page: the watch may hold a workout of an earlier run.
        container.phone.link.forgetSnapshot()
        guard loaded != nil else { return }
        container.rest.stop()
        discard()
        loaded = nil
    }

    func retry() {
        failed = false
        if let webView { load(webView) } else { open() }
    }

    func becameActive() {
        // The first try often fails while iOS still asks about the local network.
        if failed {
            retry()
        } else {
            treadmillChanged()
        }
    }

    /// A result may wait for `treadmillTake`; without a page it asks when it starts.
    func treadmillChanged() {
        guard let webView, isServerPage(webView) else { return }
        let task = BackgroundTask("treadmill result")
        webView.evaluateJavaScript(Self.treadmillChangedScript) { _, _ in task.end() }
    }

    func load(_ view: WKWebView) {
        guard let loaded, let url = URL(string: loaded.url + "/") else {
            failed = true
            return
        }
        view.load(URLRequest(url: url))
    }

    func isServerPage(_ view: WKWebView) -> Bool {
        view === webView && WebOrigin.same(loaded?.url, view.url?.absoluteString)
    }

    /// Another page is loading: nothing of the one before is heard or told.
    func pageGone() {
        chrome.pageGone()
        container.phone.link.deliver = nil
    }

    func pageFailed(_ message: String) {
        container.log.error(where: "web", message: message)
        pageGone()
        failed = true
    }

    /// Hands what waits to the page.
    func pageReady(_ view: WKWebView) {
        failed = false
        guard isServerPage(view) else { return }
        container.phone.link.deliver = { [weak self, weak view] message, done in
            guard let self, let view, self.isServerPage(view) else {
                done(false)
                return
            }
            let task = BackgroundTask("watch events")
            view.evaluateJavaScript(eventsScript(message)) { result, _ in
                done((result as? Bool) == true)
                task.end()
            }
        }
        treadmillChanged()
    }

    private func discard() {
        pageGone()
        webView?.navigationDelegate = nil
        webView?.uiDelegate = nil
        webView?.stopLoading()
        webView?.removeFromSuperview()
        webView = nil
        failed = false
    }

    private func makeWebView() -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.userContentController.addUserScript(
            WKUserScript(source: hostScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = true
        view.allowsLinkPreview = false
        // The theme's colour until the page paints, not white.
        let background = UIColor(Palette.background)
        view.isOpaque = false
        view.backgroundColor = background
        view.underPageBackgroundColor = background
        view.scrollView.backgroundColor = background
        // The page keeps clear of the edges itself, with env(safe-area-inset-*).
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        view.scrollView.pinchGestureRecognizer?.isEnabled = false
        return view
    }

    /// The call of the page that came through the prompt; "" when there is nothing to answer.
    func answer(_ call: HostCall) -> String {
        #if DEBUG
        print("host \(call.debugName)")
        fflush(stdout)
        #endif
        switch call {
        case .token:
            return loaded?.token ?? ""
        case let .restSince(startEpochMs):
            container.rest.since(startEpochMs: startEpochMs)
        case let .restStart(endEpochMs, title, text):
            container.rest.start(endEpochMs: endEpochMs, title: title, text: text)
        case .restStop:
            container.rest.stop()
        case let .watchPublish(json):
            container.phone.link.publish(json)
            // The page is surely running now.
            container.phone.link.flush()
        case let .treadmillOpen(workoutId, setId):
            openMachine(workoutId, setId, .treadmill)
        case let .machineOpen(workoutId, setId, kind):
            openMachine(workoutId, setId, kind)
        case .treadmillTake:
            return container.handoff.take()
        case .treadmillRecording:
            return recordedSetJson(container.treadmill.recordedSet())
        case let .treadmillDone(workoutId, setId):
            if let ref = setRef(workoutId, setId) { container.treadmill.setDone(ref) }
        case let .treadmillUndone(workoutId, setId):
            if let ref = setRef(workoutId, setId) { container.treadmill.setUndone(ref) }
        case .ownTabs:
            chrome.ownTabs()
            container.phone.link.flush()
        case .settingsOpen:
            chrome.settingsOpen()
            container.router.show(.settings)
            chrome.settingsShown()
        case let .units(system):
            TreadmillFormat.setUnits(system)
        }
        return ""
    }

    private func openMachine(_ workoutId: String, _ setId: String, _ kind: MachineKind) {
        guard let ref = setRef(workoutId, setId) else { return }
        container.treadmill.openForSet(ref)
        container.treadmillModel.request(kind)
        container.router.showTreadmill()
    }
}

#if DEBUG
private extension HostCall {
    /// The method only: never arguments or the token.
    var debugName: String {
        switch self {
        case .token: "token"
        case .restSince: "restSince"
        case .restStart: "restStart"
        case .restStop: "restStop"
        case .watchPublish: "watchPublish"
        case .treadmillOpen: "treadmillOpen"
        case .machineOpen: "machineOpen"
        case .treadmillTake: "treadmillTake"
        case .treadmillRecording: "treadmillRecording"
        case .treadmillDone: "treadmillDone"
        case .treadmillUndone: "treadmillUndone"
        case .ownTabs: "ownTabs"
        case .settingsOpen: "settingsOpen"
        case .units: "units"
        }
    }
}
#endif
