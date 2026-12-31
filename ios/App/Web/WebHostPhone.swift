// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI
import WebKit

/// Moving between the phone and a server (docs/app-host.md): the app asks, the page does the rest.
extension WebHost {
    private static let leavingSeconds = 5.0

    /// The phone's data not yet on the server; nil when there are none.
    private func waiting() -> (copy: String, counts: CopyCounts)? {
        guard !container.settings.phoneMoved else { return nil }
        let copy = container.pageCopy.read()
        guard let counts = CopyCounts(of: copy), counts.hasData else { return nil }
        return (copy, counts)
    }

    /// For a server's page.
    func phoneState() -> String {
        guard container.settings.hasPage else { return "" }
        return waiting() == nil ? "empty" : "data"
    }

    func askPhone(name: String, again: Bool) {
        let settings = container.settings
        guard let config = settings.config, onAnswer == nil else { return }
        guard again || !settings.phoneAsked, let (copy, counts) = waiting() else {
            tell(phoneAnsweredScript(copy: nil))
            return
        }
        let upload = PhoneQuestion.upload(
            host: serverHost(config.url), workouts: counts.workouts, routines: counts.routines, name: shownName(name))
        ask(upload) { [weak self] yes in
            guard let self, settings.config == config else { return }
            do {
                try settings.answerPhone(yes)
                self.tell(phoneAnsweredScript(copy: yes ? copy : nil))
            } catch {
                self.container.log.error(where: "phone", message: error.localizedDescription)
                self.tell(phoneAnsweredScript(copy: nil))
            }
        }
    }

    /// `backup` is nil when the page gave none that can be used.
    func askLeave(backup: String?, complete: Bool) {
        let settings = container.settings
        guard let config = settings.config else { return }
        // What another server left is still to be read: it is not overwritten.
        guard let backup, settings.hasPage, !settings.handReady else {
            tell(LeaveResult.failed.script)
            return
        }
        guard onAnswer == nil else {
            tell(LeaveResult.closed.script)
            return
        }
        ask(.leave(host: serverHost(config.url), complete: complete, unsent: settings.unsent)) { [weak self] yes in
            guard let self, settings.config == config else { return }
            guard yes else {
                self.tell(LeaveResult.closed.script)
                return
            }
            do {
                try self.container.leaveServer(hand: handText(backup: backup, replace: settings.phoneMoved && complete))
            } catch {
                self.container.log.error(where: "phone", message: error.localizedDescription)
                self.tell(LeaveResult.failed.script)
            }
        }
    }

    func handDone() {
        do {
            try container.settings.dropHand()
            try container.pageHand.keep("")
        } catch {
            container.log.error(where: "phone", message: error.localizedDescription)
        }
    }

    /// The answer of the dialog.
    func answer(_ yes: Bool) {
        let act = onAnswer
        question = nil
        onAnswer = nil
        // Later: a yes may put another page, or none, under the dialog that is closing.
        Task { @MainActor in act?(yes) }
    }

    /// The page inside the app frees its animations. It is kept a little, no longer shown, to do so.
    func tellLeaving(_ view: WKWebView) {
        view.evaluateJavaScript(phoneLeavingScript, completionHandler: nil)
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(Self.leavingSeconds))
            _ = view
        }
    }

    private func ask(_ asked: PhoneQuestion, answered: @escaping @MainActor (Bool) -> Void) {
        onAnswer = answered
        question = asked
    }

    private func tell(_ script: String) {
        guard let webView, isOwnPage(webView) else { return }
        webView.evaluateJavaScript(script, completionHandler: nil)
    }
}

/// The dialog of `WebHost.question`, over whatever screen is open.
struct PhoneQuestionAlert: ViewModifier {
    @ObservedObject var host: WebHost

    func body(content: Content) -> some View {
        content.alert(title, isPresented: shown, presenting: host.question) { question in
            switch question {
            case .upload:
                Button(L("phone_upload_no"), role: .cancel) { host.answer(false) }
                Button(L("phone_upload_yes")) { host.answer(true) }
            case .leave:
                Button(L("action_back"), role: .cancel) { host.answer(false) }
                Button(L("phone_leave_yes")) { host.answer(true) }
            }
        } message: { question in
            Text(text(question))
        }
    }

    /// SwiftUI may put this to false before the action of the button; closed without a button, the answer is no.
    private var shown: Binding<Bool> {
        Binding(get: { host.question != nil }, set: { shown in
            guard !shown else { return }
            host.question = nil
            Task { @MainActor in
                if host.question == nil, host.onAnswer != nil { host.answer(false) }
            }
        })
    }

    private var title: String {
        switch host.question {
        case let .upload(name, _, _, _): L("phone_upload_title", name)
        case let .leave(name, _, _): L("phone_leave_title", name)
        case nil: ""
        }
    }

    private func text(_ question: PhoneQuestion) -> String {
        switch question {
        case let .upload(_, workouts, routines, name):
            return L("phone_upload_text", String(workouts), String(routines), name)
        case let .leave(_, complete, unsent):
            let main = L(complete ? "phone_leave_text" : "phone_leave_text_incomplete")
            return unsent > 0 ? main + "\n\n" + L("phone_leave_unsent", String(unsent)) : main
        }
    }
}
