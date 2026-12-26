// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Time-ordered ids (RFC 9562, version 7), as in the other apps.
public enum UuidV7 {
    public static func generate(
        nowMs: Int64 = Int64(Date().timeIntervalSince1970 * 1000),
        random: () -> UInt8 = { UInt8.random(in: .min ... .max) }
    ) -> String {
        var bytes = (0..<16).map { _ in random() }
        for index in 0..<6 { bytes[index] = UInt8((nowMs >> (8 * (5 - Int64(index)))) & 0xFF) }
        bytes[6] = bytes[6] & 0x0F | 0x70
        bytes[8] = bytes[8] & 0x3F | 0x80
        let hex = bytes.map { String(format: "%02x", $0) }.joined()
        let cuts = [0, 8, 12, 16, 20, 32]
        return zip(cuts, cuts.dropFirst())
            .map { String(hex.dropFirst($0).prefix($1 - $0)) }
            .joined(separator: "-")
    }
}
