// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A ZIP with the files stored as they are, to share several as one. No ZIP64: the test log stays far below.
public enum ZipWriter {
    public enum Failure: Error {
        case tooLarge
    }

    private static let table: [UInt32] = (0..<256).map { index in
        (0..<8).reduce(UInt32(index)) { value, _ in value & 1 == 1 ? 0xEDB8_8320 ^ (value >> 1) : value >> 1 }
    }

    static func crc32(_ data: Data) -> UInt32 {
        ~data.reduce(~UInt32(0)) { table[Int(($0 ^ UInt32($1)) & 0xFF)] ^ ($0 >> 8) }
    }

    /// Writes `files` into `target`, each under its own name. A file that cannot be read is left out.
    public static func zip(_ files: [URL], to target: URL, date: Date = Date()) throws {
        let (time, day) = dosTime(date)
        var body = Data()
        var directory = Data()
        var count = 0
        for file in files {
            guard let data = try? Data(contentsOf: file) else { continue }
            let name = Data(file.lastPathComponent.utf8)
            guard data.count < Int(Int32.max), body.count < Int(Int32.max), count < 0xFFFF else {
                throw Failure.tooLarge
            }
            // Version needed, flags (UTF-8 names), method (stored), time, date, checksum, sizes, lengths.
            var common = Data()
            common.put16(20)
            common.put16(0x0800)
            common.put16(0)
            common.put16(time)
            common.put16(day)
            common.put32(crc32(data))
            common.put32(UInt32(data.count))
            common.put32(UInt32(data.count))
            common.put16(UInt16(name.count))
            common.put16(0)
            let offset = UInt32(body.count)
            body.put32(0x0403_4B50)
            body.append(common)
            body.append(name)
            body.append(data)
            directory.put32(0x0201_4B50)
            directory.put16(20)
            directory.append(common)
            // Comment length, disk, attributes.
            directory.put16(0)
            directory.put16(0)
            directory.put16(0)
            directory.put32(0)
            directory.put32(offset)
            directory.append(name)
            count += 1
        }
        let start = UInt32(body.count)
        body.append(directory)
        body.put32(0x0605_4B50)
        body.put16(0)
        body.put16(0)
        body.put16(UInt16(count))
        body.put16(UInt16(count))
        body.put32(UInt32(directory.count))
        body.put32(start)
        body.put16(0)
        try body.write(to: target, options: .atomic)
    }

    private static func dosTime(_ date: Date) -> (UInt16, UInt16) {
        let parts = Calendar(identifier: .gregorian)
            .dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
        let year = min(max((parts.year ?? 1980) - 1980, 0), 127)
        let time = (parts.hour ?? 0) << 11 | (parts.minute ?? 0) << 5 | (parts.second ?? 0) / 2
        let day = year << 9 | (parts.month ?? 1) << 5 | (parts.day ?? 1)
        return (UInt16(time), UInt16(day))
    }
}

private extension Data {
    mutating func put16(_ value: UInt16) {
        append(contentsOf: [UInt8(value & 0xFF), UInt8(value >> 8)])
    }

    mutating func put32(_ value: UInt32) {
        put16(UInt16(value & 0xFFFF))
        put16(UInt16(value >> 16))
    }
}
