// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The switch of the test mode and what can be done with its files.
@MainActor
final class TestModeModel: ObservableObject {
    @Published private(set) var enabled: Bool
    @Published private(set) var hasFiles = false
    @Published var shared: SharedFile?
    @Published var shareFailed = false

    private let mode: TestMode

    init(mode: TestMode) {
        self.mode = mode
        enabled = mode.enabled
    }

    func refresh() { hasFiles = !mode.files().isEmpty }

    func setEnabled(_ on: Bool) {
        mode.setEnabled(on)
        enabled = on
        refresh()
    }

    /// All the files in one ZIP.
    func share() {
        let target = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("lifttracker-test.zip")
        do {
            try ZipWriter.zip(mode.files(), to: target)
            shared = SharedFile(url: target)
        } catch {
            shareFailed = true
        }
    }

    func delete() {
        mode.delete()
        refresh()
    }
}

struct TestModeRows: View {
    @ObservedObject var model: TestModeModel
    @State private var confirmDelete = false

    init(model: TestModeModel) { self.model = model }

    var body: some View {
        let on = Binding(get: { model.enabled }, set: { model.setEnabled($0) })
        SettingsRow(L("test_mode_title"), description: L("test_mode_desc"), action: { on.wrappedValue.toggle() }) {
            AppSwitch(L("test_mode_title"), isOn: on)
        }
        .onAppear { model.refresh() }
        .sheet(item: $model.shared) { file in ShareSheet(url: file.url) }
        .alert(L("test_mode_share_failed"), isPresented: $model.shareFailed) {
            Button(L("action_ok"), role: .cancel) {}
        }
        .confirmationDialog(L("test_mode_delete_confirm"), isPresented: $confirmDelete, titleVisibility: .visible) {
            Button(L("action_delete"), role: .destructive) { model.delete() }
            Button(L("action_back"), role: .cancel) {}
        }
        if model.hasFiles {
            SettingsRow(L("test_mode_share"), description: L("test_mode_share_desc"), action: { model.share() })
            SecondaryButton(L("test_mode_delete"), danger: true) { confirmDelete = true }
                .padding(.horizontal, pageMargin)
                .padding(.vertical, 10)
        }
    }
}
