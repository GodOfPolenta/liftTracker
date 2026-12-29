// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI
import UIKit
import WebKit

/// The web view with the web app, a server's or the one inside the app (docs/app-host.md). It belongs to the app and
/// not to a screen, so that a workout in progress is not loaded again. Another server or token gets a new one, with a new history.
@MainActor
final class WebHost: NSObject, ObservableObject {
    private static let treadmillChangedScript =
        "window.LiftTrackerTreadmill && window.LiftTrackerTreadmill.changed && window.LiftTrackerTreadmill.changed(); true"

    @Published private(set) var webView: WKWebView?
    @Published private(set) var failed = false
    /// The page's own tabs and its request for the app's settings.
    @Published private(set) var chrome = PageChrome()

    unowned let container: AppContainer
    /// The page's address and token; the page inside the app has no token.
    private(set) var loaded: ServerConfig?
    private let phonePage = PhonePageFiles()
    /// The server's page kept on the phone, for when the server is out of reach (docs/ios.md).
    private let savedPage = SavedPageStore(folder: AppFolders.support)
    /// The load of the saved page, while it is the last one.
    private var savedNavigation: WKNavigation?
    private var serverWait: Task<Void, Never>?
    private static let serverWaitSeconds = 4.0
    private let fileSaver = PageFileSaver()

    /// The page inside the app is the one loaded.
    var showsPhonePage: Bool { loaded?.url == PhonePage.url }

    init(container: AppContainer) {
        self.container = container
        super.init()
    }

    /// Loads the page to show; does nothing when it is already there.
    func open() {
        guard let page = container.settings.page else {
            close()
            return
        }
        if webView != nil && loaded == page { return }
        // Another page: the workout and the rest of the one before have no page any more.
        if let loaded, !WebOrigin.same(loaded.url, page.url) {
            container.phone.link.forgetSnapshot()
            container.rest.stop()
        }
        discard()
        loaded = page
        let view = makeWebView()
        webView = view
        load(view)
    }

    /// The server was removed and the phone not chosen: no page and no rest of it remain.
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
        guard let webView, isOwnPage(webView) else { return }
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

    /// The page wanted is the one in the web view.
    func isOwnPage(_ view: WKWebView) -> Bool {
        view === webView && WebOrigin.same(loaded?.url, view.url?.absoluteString)
    }

    /// Another page is loading: nothing of the one before is heard or told.
    func pageGone() {
        chrome.pageGone()
        container.phone.link.deliver = nil
    }

    /// The server gave no page: the saved one takes its place, if there is one.
    func pageFailed(_ message: String) {
        container.log.error(where: "web", message: message)
        pageGone()
        serverWait?.cancel()
        guard let view = webView, !showsPhonePage, savedNavigation == nil else {
            failed = true
            return
        }
        // Later: WebKit is still ending the load that failed.
        Task { @MainActor [weak self, weak view] in
            guard let self, let view, view === self.webView else { return }
            if !self.showSavedPage(view) { self.failed = true }
        }
    }

    /// A load began. Away from home the server's address may never answer, and WebKit would wait a minute.
    func loadStarted(_ navigation: WKNavigation?) {
        pageGone()
        serverWait?.cancel()
        if let savedNavigation, savedNavigation === navigation { return }
        savedNavigation = nil
        guard !showsPhonePage else { return }
        serverWait = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(Self.serverWaitSeconds))
            guard !Task.isCancelled, let self, let view = self.webView else { return }
            _ = self.showSavedPage(view)
        }
    }

    /// The page begins to arrive.
    func loadCommitted() {
        serverWait?.cancel()
    }

    /// Shows the saved page under the server's address, where the page finds its data. False when there is none.
    private func showSavedPage(_ view: WKWebView) -> Bool {
        guard let loaded, let page = savedPage.read(server: loaded.url), let url = URL(string: loaded.url + "/") else { return false }
        let answer = page.answer(nonce: UUID().uuidString)
        guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: answer.headers)
        else { return false }
        container.log.error(where: "web", message: "server out of reach, saved page")
        #if DEBUG
        print("host saved page")
        fflush(stdout)
        #endif
        view.stopLoading()
        #if DEBUG
        let all = ProcessInfo.processInfo.arguments
        let variant = all.firstIndex(of: "-variant").map { all[$0 + 1] } ?? "A"
        print("trial variant \(variant) bytes=\(answer.body.count)")
        Task { @MainActor [weak self] in
            for second in [2, 6, 10] {
                try? await Task.sleep(for: .seconds(second == 2 ? 2 : 4))
                self?.webView?.evaluateJavaScript("document.readyState + ' ' + document.scripts.length + ' ' + (document.querySelector('#root')||{innerText:'none'}).innerText.slice(0,80)") { r, e in
                    print("trial native \(second)s \(String(describing: r).replacingOccurrences(of: "\n", with: "/")) \(e.map { ($0 as NSError).userInfo.description.prefix(200).description } ?? "")")
                    fflush(stdout)
                }
            }
        }
        let small = Data("<!doctype html><html><body><div id=root>small</div></body></html>".utf8)
        switch variant {
        case "B": // a small page, same headers
            savedNavigation = view.loadSimulatedRequest(URLRequest(url: url), response: HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/html; charset=utf-8"])!, responseData: small)
            return true
        case "C":
            savedNavigation = view.loadHTMLString(String(decoding: answer.body, as: UTF8.self), baseURL: url)
            return true
        case "D": // a web view of its own
            view.navigationDelegate = nil
            let fresh = makeWebView()
            webView = fresh
            savedNavigation = fresh.loadSimulatedRequest(URLRequest(url: url), response: response, responseData: answer.body)
            return true
        case "E": // without the lengths and the policy
            savedNavigation = view.loadSimulatedRequest(URLRequest(url: url), response: HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/html; charset=utf-8"])!, responseData: answer.body)
            return true
        case "F":
            savedNavigation = view.loadSimulatedRequest(URLRequest(url: url), responseHTML: String(decoding: answer.body, as: UTF8.self))
            return true
        case "G":
            savedNavigation = view.load(answer.body, mimeType: "text/html", characterEncodingName: "utf-8", baseURL: url)
            return true
        case "H": // the first web view, without the scripts at the start of the page
            view.configuration.userContentController.removeAllUserScripts()
        default: break
        }
        #endif
        savedNavigation = view.loadSimulatedRequest(URLRequest(url: url), response: response, responseData: answer.body)
        return true
    }

    /// Keeps the page the server has now, if it is not the one kept already.
    private func keepServerPage() {
        guard let server = loaded?.url, !showsPhonePage else { return }
        let store = savedPage
        let log = container.log
        Task.detached(priority: .utility) {
            let transport = UrlSessionTransport()
            let read: @Sendable (String) async -> Data? = { path in
                guard let url = URL(string: server + path), let answer = try? await transport.answer(to: URLRequest(url: url)),
                      answer.code == 200
                else { return nil }
                return answer.body
            }
            guard let index = await read("/") else { return }
            let html = String(decoding: index, as: UTF8.self)
            guard let script = SavedPage.script(of: html), store.read(server: server)?.script != script,
                  let page = await SavedPage.make(server: server, html: html, read: read)
            else { return }
            do {
                try store.keep(page)
            } catch {
                log.error(where: "web", message: error.localizedDescription)
            }
        }
    }

    /// Hands what waits to the page.
    func pageReady(_ view: WKWebView, _ navigation: WKNavigation?) {
        failed = false
        guard isOwnPage(view) else { return }
        if savedNavigation == nil || savedNavigation !== navigation { keepServerPage() }
        container.phone.link.deliver = { [weak self, weak view] message, done in
            guard let self, let view, self.isOwnPage(view) else {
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
        serverWait?.cancel()
        savedNavigation = nil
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
        #if DEBUG
        configuration.userContentController.addUserScript(WKUserScript(source: #"""
        (() => {
          const say = (t) => { try { window.prompt("lifttracker-trial", t); } catch (e) {} };
          addEventListener("error", (e) => say("error " + e.message + " " + (e.filename || "").slice(0, 60) + ":" + e.lineno + " " + (e.target && e.target.tagName)), true);
          addEventListener("unhandledrejection", (e) => say("rejection " + e.reason));
          addEventListener("securitypolicyviolation", (e) => say("csp " + e.violatedDirective + " " + String(e.blockedURI).slice(0, 80)));
          say("start " + location.href + " origin=" + origin + " secure=" + isSecureContext);
          const look = async (when) => {
            let dbs = "?"; try { dbs = (await indexedDB.databases()).map((d) => d.name).join(","); } catch (e) { dbs = String(e); }
            const root = document.querySelector("#root");
            say(when + " ready=" + document.readyState + " scripts=" + document.scripts.length + " root=" + (root ? root.innerText.slice(0, 160).replace(/\n/g, "/") : "none") + " dbs=" + dbs);
          };
          setTimeout(() => look("3s"), 3000); setTimeout(() => look("10s"), 10000);
        })();
        """#, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #endif
        if showsPhonePage {
            configuration.setURLSchemeHandler(phonePage, forURLScheme: PhonePage.scheme)
            #if DEBUG
            if Demo.checksPhonePage {
                configuration.userContentController.addUserScript(
                    WKUserScript(source: DemoPhonePage.script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
            }
            #endif
        }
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
        case let .unsent(count):
            // The page inside the app has no server to send to.
            if !showsPhonePage { try? container.settings.keepUnsent(count) }
        case let .saveFile(name, json):
            guard let json else {
                saved(.failed)
                break
            }
            fileSaver.save(name: name, content: json) { [weak self] in self?.saved($0) }
        case let .copyKeep(json):
            guard showsPhonePage else { break }
            do {
                try container.pageCopy.keep(json)
            } catch {
                container.log.error(where: "copy", message: error.localizedDescription)
            }
        case .copyRead:
            return showsPhonePage ? container.pageCopy.read() : ""
        }
        return ""
    }

    private func saved(_ result: SaveResult) {
        guard let webView, isOwnPage(webView) else { return }
        webView.evaluateJavaScript(result.script, completionHandler: nil)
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
        case .unsent: "unsent"
        case .saveFile: "saveFile"
        case .copyKeep: "copyKeep"
        case .copyRead: "copyRead"
        }
    }
}
#endif
