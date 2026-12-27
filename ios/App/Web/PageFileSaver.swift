// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import UIKit

/// The page's `saveFile`: the system's page to save a file, one file at a time.
@MainActor
final class PageFileSaver: NSObject, UIDocumentPickerDelegate {
    private struct Pending {
        let folder: URL
        let picker: UIDocumentPickerViewController
        let done: @MainActor (SaveResult) -> Void
    }

    private var pending: Pending?

    func save(name: String, content: String, done: @escaping @MainActor (SaveResult) -> Void) {
        guard let before = pending else {
            open(name: name, content: content, done: done)
            return
        }
        // The page has given up the file before by itself: an answer now would be taken for the new one's.
        pending = nil
        before.picker.delegate = nil
        try? FileManager.default.removeItem(at: before.folder)
        if before.picker.presentingViewController == nil {
            open(name: name, content: content, done: done)
        } else {
            before.picker.dismiss(animated: false) { [weak self] in
                self?.open(name: name, content: content, done: done)
            }
        }
    }

    private func open(name: String, content: String, done: @escaping @MainActor (SaveResult) -> Void) {
        // A folder of its own: the name of the file is the one proposed.
        let folder = FileManager.default.temporaryDirectory
            .appendingPathComponent("save-\(UUID().uuidString)", isDirectory: true)
        let file = folder.appendingPathComponent(safeFileName(name))
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try Data(content.utf8).write(to: file, options: .atomic)
        } catch {
            try? FileManager.default.removeItem(at: folder)
            done(.failed)
            return
        }
        guard let top = topViewController() else {
            try? FileManager.default.removeItem(at: folder)
            done(.failed)
            return
        }
        let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
        picker.delegate = self
        // Closed only with its buttons, which always answer.
        picker.isModalInPresentation = true
        pending = Pending(folder: folder, picker: picker, done: done)
        top.present(picker, animated: true)
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        finish(controller, urls.isEmpty ? .failed : .saved)
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finish(controller, .closed)
    }

    private func finish(_ controller: UIDocumentPickerViewController, _ result: SaveResult) {
        guard let pending, pending.picker === controller else { return }
        self.pending = nil
        try? FileManager.default.removeItem(at: pending.folder)
        pending.done(result)
    }
}
