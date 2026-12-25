// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore

/// `PUT /api/v1/cardio/{id}` for `CardioSync`.
@MainActor
final class CardioUploader: CardioUploading {
    private let config: ServerConfig
    private let api = ApiClient()

    init(config: ServerConfig) { self.config = config }

    func putCardio(id: String, json: String, completion: @escaping @MainActor (_ status: Int?) -> Void) {
        let api = api
        let config = config
        Task { @MainActor in
            let result = await api.putCardio(config, sessionId: id, json: json)
            completion(result.code)
        }
    }
}
