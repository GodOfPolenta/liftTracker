// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// What the signed app's `embedded.mobileprovision` says (docs/ios.md, "Check the installation"). The file
/// is a signed container with an XML property list inside; the signature is not checked here.
public struct EmbeddedProfile: Equatable, Sendable {
    public let created: Date?
    /// Until when the signature is valid.
    public let expires: Date?
    public let hasHealthKit: Bool

    public static func parse(_ data: Data) -> EmbeddedProfile? {
        guard let start = data.range(of: Data("<?xml".utf8)),
              let end = data.range(of: Data("</plist>".utf8), in: start.upperBound..<data.endIndex),
              let plist = try? PropertyListSerialization.propertyList(
                  from: data.subdata(in: start.lowerBound..<end.upperBound), options: [], format: nil),
              let root = plist as? [String: Any]
        else { return nil }
        let entitlements = root["Entitlements"] as? [String: Any]
        let health = entitlements?["com.apple.developer.healthkit"] as? Bool
        return EmbeddedProfile(
            created: root["CreationDate"] as? Date,
            expires: root["ExpirationDate"] as? Date,
            hasHealthKit: health == true)
    }
}
