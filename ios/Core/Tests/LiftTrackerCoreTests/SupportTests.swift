// SPDX-License-Identifier: AGPL-3.0-or-later
import Testing
@testable import LiftTrackerCore

@MainActor
struct SupportTests {
    @Test func uuidV7HoldsTimeVersionAndVariant() {
        let id = UuidV7.generate(nowMs: 0x0198_ABCD_EF01, random: { 0xFF })
        #expect(id == "0198abcd-ef01-7fff-bfff-ffffffffffff")
    }

    @Test func everyRunsUntilCancelled() {
        let time = TestScheduler()
        var runs = 0
        let loop = time.every(1000) { runs += 1 }
        time.advance(3500)
        #expect(runs == 3)
        loop.cancel()
        time.advance(5000)
        #expect(runs == 3)
    }
}
