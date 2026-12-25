// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

struct HealthAccess: Equatable {
    var available = true
    /// The permission request has been shown; iOS does not say what was allowed.
    var asked = false
    var serverConfigured = false
    var requestFailed = false
}

/// The Apple Health sync and what its screen shows.
@MainActor
final class HealthModel: ObservableObject {
    @Published private(set) var access: HealthAccess?
    @Published private(set) var status = HealthSyncStatus()

    private let settings: ServerSettingsStore
    private let log: TestLogProxy
    private let source = HealthKitSource()
    private lazy var syncer: HealthSync = makeSync()
    private var requestFailed = false

    init(settings: ServerSettingsStore, log: TestLogProxy) {
        self.settings = settings
        self.log = log
    }

    /// Outlives the screen that asked for it.
    func sync(onlyIfDue: Bool) {
        guard settings.config != nil else { return }
        let syncer = syncer
        let task = BackgroundTask("health sync")
        Task {
            if onlyIfDue { await syncer.syncIfDue() } else { await syncer.sync() }
            let result = await syncer.status()
            status = result
            if result.error == .readFailed { log.error(where: "healthkit", message: "read failed") }
            task.end()
        }
    }

    func refresh() {
        Task {
            access = HealthAccess(
                available: source.hasHealthData,
                asked: await source.wasAsked(),
                serverConfigured: settings.config != nil,
                requestFailed: requestFailed)
            status = await syncer.status()
        }
    }

    func requestAccess() {
        Task {
            do {
                try await source.requestAccess()
                requestFailed = false
                // What may be read may have changed: everything is read again.
                await syncer.reset()
                sync(onlyIfDue: false)
            } catch {
                requestFailed = true
                log.error(where: "healthkit", message: error.localizedDescription)
            }
            refresh()
        }
    }

    private func makeSync() -> HealthSync {
        let settings = settings
        return HealthSync(
            source: source,
            store: FileHealthStateStore(folder: AppFolders.support),
            server: { settings.config },
            api: ApiClient(),
            onStatus: { [weak self] status in
                Task { @MainActor in self?.status = status }
            })
    }
}
