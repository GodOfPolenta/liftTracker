// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct UploadRulesTests {
    @Test func classifiesStatusCodes() {
        #expect(UploadRules.classify(200) == .ok)
        #expect(UploadRules.classify(409) == .conflict)
        #expect(UploadRules.classify(401) == .unauthorized)
        #expect(UploadRules.classify(400) == .clientError)
        #expect(UploadRules.classify(302) == .clientError)
        #expect(UploadRules.classify(503) == .serverError)
    }

    @Test func documentErrors() {
        #expect(UploadRules.workoutError(200) == nil)
        #expect(UploadRules.workoutError(409) == nil)
        #expect(UploadRules.workoutError(401) == .unauthorized)
        #expect(UploadRules.workoutError(422) == .rejected)
        #expect(UploadRules.workoutError(500) == .server)
    }

    @Test func retryOnlyTransientErrors() {
        #expect(UploadError.unreachable.retryable)
        #expect(UploadError.server.retryable)
        #expect(!UploadError.unauthorized.retryable)
        #expect(!UploadError.rejected.retryable)
    }

    @Test func connectionStatus() {
        #expect(UploadRules.connectionStatus(200) == .ok)
        #expect(UploadRules.connectionStatus(401) == .unauthorized)
        #expect(UploadRules.connectionStatus(404) == .other)
        #expect(UploadRules.connectionStatus(500) == .other)
    }
}
