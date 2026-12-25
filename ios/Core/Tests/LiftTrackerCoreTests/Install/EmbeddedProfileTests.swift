// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct EmbeddedProfileTests {
    /// Bytes of the signature around the property list, as in a real profile.
    private func profile(_ body: String) -> Data {
        var data = Data([0x30, 0x82, 0x1f, 0x00, 0xff])
        data.append(Data("""
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
        <plist version="1.0">\(body)</plist>
        """.utf8))
        data.append(Data([0x00, 0xa0, 0x80, 0xff]))
        return data
    }

    @Test func datesAndHealthKit() throws {
        let found = try #require(EmbeddedProfile.parse(profile("""
        <dict><key>CreationDate</key><date>2026-12-20T10:00:00Z</date>
        <key>ExpirationDate</key><date>2026-12-27T10:00:00Z</date>
        <key>Entitlements</key><dict><key>com.apple.developer.healthkit</key><true/></dict></dict>
        """)))
        #expect(found.created == Date(timeIntervalSince1970: 1_797_760_800))
        #expect(found.expires == Date(timeIntervalSince1970: 1_798_365_600))
        #expect(found.hasHealthKit)
    }

    @Test func missingThingsAreAbsent() {
        let empty = EmbeddedProfile(created: nil, expires: nil, hasHealthKit: false)
        #expect(EmbeddedProfile.parse(profile("<dict/>")) == empty)
        #expect(EmbeddedProfile.parse(profile(
            "<dict><key>Entitlements</key><string>x</string><key>ExpirationDate</key><string>y</string></dict>"
        )) == empty)
    }

    @Test func otherDataIsNoProfile() {
        #expect(EmbeddedProfile.parse(Data()) == nil)
        #expect(EmbeddedProfile.parse(Data("<?xml".utf8)) == nil)
        #expect(EmbeddedProfile.parse(Data("</plist><?xml".utf8)) == nil)
        #expect(EmbeddedProfile.parse(profile("<dict><key>")) == nil)
        #expect(EmbeddedProfile.parse(profile("<array/>")) == nil)
        #expect(EmbeddedProfile.parse(Data((0..<4096).map { UInt8($0 % 251) })) == nil)
    }
}
