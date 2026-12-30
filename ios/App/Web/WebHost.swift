// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI
import UIKit
import WebKit

/// The web view with the web app, a server's or the one inside the app (docs/app-host.md). It belongs to the app and
/// not to a screen, so that a workout in progress is not loaded again. Another server or token gets a new one, with a new history.
@MainActor
final class WebHost: NSObject, ObservableObject {
    @Published private(set) var webView: WKWebView?
    @Published private(set) var failed = false
    /// The page's own tabs and its request for the app's settings.
    @Published private(set) var chrome = PageChrome()

    /// The question on the screen, one at a time (WebHostPhone.swift).
    @Published var question: PhoneQuestion?
    var onAnswer: (@MainActor (Bool) -> Void)?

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
    /// The last link that opened the app, until the page can show it.
    private var waitingLink: String?
    private var ready = false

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
            if let webView, showsPhonePage { tellLeaving(webView) }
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
        let script = treadmillChangedScript(
            result: container.handoff.result, recording: recordedSetJson(container.treadmill.recordedSet()))
        webView.evaluateJavaScript(script) { _, _ in task.end() }
    }

    func load(_ view: WKWebView) {
        ready = false
        guard let loaded, let url = URL(string: loaded.url + "/") else {
            failed = true
            return
        }
        prepare(view.configuration.userContentController)
        view.load(URLRequest(url: url))
    }

    /// The page wanted is the one in the web view.
    func isOwnPage(_ view: WKWebView) -> Bool {
        view === webView && WebOrigin.same(loaded?.url, view.url?.absoluteString)
    }

    /// Another page is loading: nothing of the one before is heard or told.
    func pageGone() {
        chrome.pageGone()
        question = nil
        onAnswer = nil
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
        deliver(to: view)
        treadmillChanged()
        ready = true
        showLink()
    }

    /// A link opened the app on `path` of the page (docs/app-host.md, "Links that open the app").
    func openLink(_ path: String) {
        waitingLink = path
        showLink()
    }

    private func showLink() {
        guard ready, let path = waitingLink, let webView, isOwnPage(webView) else { return }
        waitingLink = nil
        webView.evaluateJavaScript(openLinkScript(path), completionHandler: nil)
    }

    private func share(_ text: String) {
        guard let top = topViewController() else { return }
        let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = top.view
        top.present(sheet, animated: true)
    }

    /// What the watch sends goes to this page.
    private func deliver(to view: WKWebView) {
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
        configuration.userContentController.add(self, name: HostCall.handlerName)
        #if DEBUG
        configuration.userContentController.add(self, name: DemoPhonePage.handlerName)
        #endif
        if showsPhonePage { configuration.setURLSchemeHandler(phonePage, forURLScheme: PhonePage.scheme) }
        prepare(configuration.userContentController)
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

    /// Gives the page that is about to load what it may ask for.
    func prepare(_ controller: WKUserContentController) {
        guard let loaded, let origin = WebOrigin.ofPage(loaded.url) else { return }
        let values = HostValues(
            token: loaded.token, result: container.handoff.result,
            recording: recordedSetJson(container.treadmill.recordedSet()),
            copy: showsPhonePage ? container.pageCopy.read() : "",
            phone: showsPhonePage ? "" : phoneState(),
            hand: showsPhonePage && container.settings.handReady ? container.pageHand.read() : "")
        controller.removeAllUserScripts()
        controller.addUserScript(WKUserScript(
            source: hostScript(for: origin, values: values), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #if DEBUG
        if showsPhonePage, Demo.checksPhonePage {
            controller.addUserScript(
                WKUserScript(source: DemoPhonePage.script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        }
        #endif
    }

    /// A call of the page.
    func receive(_ call: HostCall, from view: WKWebView) {
        #if DEBUG
        print("host \(call.debugName)")
        fflush(stdout)
        #endif
        switch call {
        case let .restSince(startEpochMs):
            container.rest.since(startEpochMs: startEpochMs)
        case let .restStart(endEpochMs, title, text):
            container.rest.start(endEpochMs: endEpochMs, title: title, text: text)
        case .restStop:
            container.rest.stop()
        case let .watchPublish(json):
            container.phone.link.publish(json)
            // The page is surely running now, also while WebKit still waits for a picture of a silent server.
            if container.phone.link.deliver == nil { deliver(to: view) }
            container.phone.link.flush()
        case let .watchRoutines(json):
            container.phone.link.publishRoutines(json)
        case let .treadmillOpen(workoutId, setId):
            openMachine(workoutId, setId, .treadmill)
        case let .machineOpen(workoutId, setId, kind):
            openMachine(workoutId, setId, kind)
        case let .treadmillTaken(result):
            container.handoff.taken(result)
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
        case let .settingsShow(subject):
            switch subject {
            case .watch: container.router.show(.watch)
            case .app: container.router.show(.phone)
            case .health: container.router.show(.health)
            case .machines:
                // Opened by hand: no set of the workout is waiting, and any machine will do.
                container.handoff.clearPending()
                container.treadmillModel.request(nil)
                container.router.show(.treadmill)
            case nil: container.router.show(.settings)
            }
        case .serverOpen:
            // As from the first screen: once connected, on to the server's page.
            container.router.show(showsPhonePage ? .connect : .server)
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
        case let .shareText(text):
            share(text)
        case let .copyKeep(json):
            guard showsPhonePage else { break }
            do {
                try container.pageCopy.keep(json)
            } catch {
                container.log.error(where: "copy", message: error.localizedDescription)
            }
        case let .phoneAsk(name, again):
            if !showsPhonePage { askPhone(name: name, again: again) }
        case .copyTaken:
            if !showsPhonePage { try? container.settings.markPhoneMoved() }
        case let .leaveServer(json, complete):
            if !showsPhonePage { askLeave(backup: json, complete: complete) }
        case .handDone:
            if showsPhonePage { handDone() }
        }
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
        case .restSince: "restSince"
        case .restStart: "restStart"
        case .restStop: "restStop"
        case .watchPublish: "watchPublish"
        case .watchRoutines: "watchRoutines"
        case .treadmillOpen: "treadmillOpen"
        case .machineOpen: "machineOpen"
        case .treadmillTaken: "treadmillTaken"
        case .treadmillDone: "treadmillDone"
        case .treadmillUndone: "treadmillUndone"
        case .ownTabs: "ownTabs"
        case .settingsOpen: "settingsOpen"
        case .settingsShow: "settingsShow"
        case .serverOpen: "serverOpen"
        case .units: "units"
        case .unsent: "unsent"
        case .saveFile: "saveFile"
        case .shareText: "shareText"
        case .copyKeep: "copyKeep"
        case .phoneAsk: "phoneAsk"
        case .copyTaken: "copyTaken"
        case .leaveServer: "leaveServer"
        case .handDone: "handDone"
        }
    }
}
#endif
