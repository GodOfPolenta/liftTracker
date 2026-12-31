// SPDX-License-Identifier: AGPL-3.0-or-later
@testable import LiftTrackerCore
import Testing

struct AppLinkTests {
    private func digits(_ count: Int) -> String { String(repeating: "1", count: count) }

    @Test func aRoutineOpensItsPage() {
        #expect(linkPath("lifttracker://routine/zAb-_9xy") == "/routine/zAb-_9xy")
        #expect(linkPath("lifttracker://routine/" + digits(60_000)) != nil)
        #expect(openLinkScript("/routine/zAb-_9xy").contains("location.hash"))
    }

    @Test func anInvitationOfACoachOpensItsPage() {
        let data = "7KQ4-M2XD-aHR0cHM6Ly9saWZ0LmV4YW1wbGUub3Jn"
        #expect(linkPath("lifttracker://coach/" + data) == "/coach/" + data)
    }

    @Test func anInvitationWithAGymOpensItsPage() {
        #expect(linkPath("lifttracker://join/zAb-_9xy") == "/join/zAb-_9xy")
        #expect(linkPath("lifttracker://join/" + digits(60_000)) != nil)
    }

    @Test(arguments: [
        "lifttracker://workout", "lifttracker://pair/abcdefgh", "https://routine/abcdefgh", "lifttracker://routine/short",
        "lifttracker://routine/abcdefgh'", "lifttracker://routine/abcdefgh/x", "lifttracker://routine/abcdefgh?a=1",
        "lifttracker://routine/abcdefgh\n", "lifttracker://routine/abcdefghè", "lifttracker://routine", "lifttracker://join/abc?x",
    ])
    func anythingElseIsIgnored(link: String) { #expect(linkPath(link) == nil) }

    @Test func aLinkTooLongIsIgnored() { #expect(linkPath("lifttracker://routine/" + digits(60_001)) == nil) }

    @Test func theTextToShare() {
        #expect(isShareable("Legs\nhttps://example.org"))
        #expect(!isShareable(" \n"))
        #expect(!isShareable(digits(64 * 1024 + 1)))
        #expect(HostCall.parse(#"{"m":"shareText","a":["Legs"]}"#) == .shareText("Legs"))
        #expect(HostCall.parse(#"{"m":"shareText","a":[""]}"#) == nil)
    }
}
