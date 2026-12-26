// SPDX-License-Identifier: AGPL-3.0-or-later

/// A characteristic value that does not match the FTMS layout.
public struct MalformedFtmsData: Error, Equatable {
    public let message: String
}

/// Little-endian reader over a BLE characteristic value. Throws `MalformedFtmsData` when data runs out.
struct ByteReader {
    private let bytes: [UInt8]
    private var offset = 0

    init(_ bytes: [UInt8]) { self.bytes = bytes }

    var remaining: Int { bytes.count - offset }

    mutating func u8() throws -> Int {
        guard offset < bytes.count else { throw MalformedFtmsData(message: "value ended at byte \(offset)") }
        defer { offset += 1 }
        return Int(bytes[offset])
    }

    mutating func u16() throws -> Int {
        let low = try u8()
        return low | (try u8() << 8)
    }

    mutating func s16() throws -> Int { Int(Int16(bitPattern: UInt16(try u16()))) }

    mutating func u24() throws -> Int {
        let low = try u16()
        return low | (try u8() << 16)
    }

    mutating func u32() throws -> Int64 {
        let low = Int64(try u16())
        return low | (Int64(try u16()) << 16)
    }
}

/// Lower-case hex with a space between bytes, for logs and debug screens.
public func ftmsHex(_ bytes: [UInt8]) -> String {
    bytes.map { ($0 < 16 ? "0" : "") + String($0, radix: 16) }.joined(separator: " ")
}

/// Rounds halves upwards, as the Kotlin code does.
func ftmsRound(_ value: Double) -> Double { (value + 0.5).rounded(.down) }
