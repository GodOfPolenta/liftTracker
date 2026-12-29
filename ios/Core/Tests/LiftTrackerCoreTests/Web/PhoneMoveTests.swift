// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct PhoneMoveTests {
    @Test func theCopyIsCounted() {
        let counts = CopyCounts(of: #"{"workouts":[{},{}],"routines":[{}],"gyms":[{}],"measurements":[{}]}"#)
        #expect(counts?.workouts == 2 && counts?.routines == 1 && counts?.others == 2 && counts?.hasData == true)
        #expect(CopyCounts(of: #"{"workouts":[]}"#)?.hasData == false)
        for bad in ["", "no", "[]"] { #expect(CopyCounts(of: bad) == nil) }
    }

    @Test func theBackupIsHandedAsItIs() throws {
        let hand = try #require(jsonObject(handText(backup: #"{"workouts":[1]}"#, replace: true)))
        #expect(hand["replace"] as? Bool == true)
        #expect((hand["backup"] as? [String: Any])?["workouts"] as? [Int] == [1])
    }

    @Test func aNameOfThePageFitsADialog() {
        #expect(shownName(" Al\u{202E}ex\n") == "Alex")
        #expect(shownName(String(repeating: "a", count: 100)).count == 60)
    }

    @Test func theServerIsNamedByItsHost() {
        #expect(serverHost("https://gym.example.org:8001") == "gym.example.org")
        #expect(serverHost("odd") == "odd")
    }

    @Test func theHandIsAFileOfItsOwn() throws {
        let folder = temporaryFolder()
        defer { try? FileManager.default.removeItem(at: folder) }
        try PageCopy(handIn: folder).keep("{}")
        #expect(PageCopy(folder: folder).read() == "" && PageCopy(handIn: folder).read() == "{}")
    }
}
