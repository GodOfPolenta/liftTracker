// SPDX-License-Identifier: AGPL-3.0-or-later
import XCTest
@testable import LiftTrackerCore

final class AppLinkTests: XCTestCase {
    func testARoutineOpensItsPage() {
        XCTAssertEqual(linkPath("lifttracker://routine/zAb-_9xy"), "/routine/zAb-_9xy")
        XCTAssertNotNil(linkPath("lifttracker://routine/" + String(repeating: "1", count: 60_000)))
    }

    func testAnythingElseIsIgnored() {
        for link in [
            "lifttracker://workout", "lifttracker://pair/abcdefgh", "https://routine/abcdefgh", "lifttracker://routine/short",
            "lifttracker://routine/abcdefgh'", "lifttracker://routine/abcdefgh/x", "lifttracker://routine/abcdefgh?a=1",
            "lifttracker://routine/abcdefgh\n", "lifttracker://routine/" + String(repeating: "1", count: 60_001),
        ] {
            XCTAssertNil(linkPath(link), link)
        }
    }

    func testTheTextToShare() {
        XCTAssertTrue(isShareable("Legs\nhttps://example.org"))
        XCTAssertFalse(isShareable(" \n"))
        XCTAssertFalse(isShareable(String(repeating: "a", count: 64 * 1024 + 1)))
    }
}
