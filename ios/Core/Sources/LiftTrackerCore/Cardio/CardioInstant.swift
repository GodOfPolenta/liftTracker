// SPDX-License-Identifier: AGPL-3.0-or-later

/// ISO 8601 instants in UTC, written as the other apps write them: the fraction only when it is
/// not zero, with three digits.
public enum CardioInstant {
    public static func string(_ ms: Int64) -> String {
        let days = floorDivide(ms, 86_400_000)
        let inDay = ms - days * 86_400_000
        // Civil date from days since 1970-01-01, in eras of 400 years starting in March.
        let z = days + 719_468
        let era = floorDivide(z, 146_097)
        let doe = z - era * 146_097
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
        let mp = (5 * doy + 2) / 153
        let day = doy - (153 * mp + 2) / 5 + 1
        let month = mp < 10 ? mp + 3 : mp - 9
        let year = yoe + era * 400 + (month <= 2 ? 1 : 0)
        func pad(_ value: Int64, _ width: Int) -> String {
            let text = String(value)
            return String(repeating: "0", count: max(0, width - text.count)) + text
        }
        let seconds = inDay / 1000
        let fraction = inDay % 1000 == 0 ? "" : "." + pad(inDay % 1000, 3)
        return "\(pad(year, 4))-\(pad(month, 2))-\(pad(day, 2))T\(pad(seconds / 3600, 2)):"
            + "\(pad(seconds / 60 % 60, 2)):\(pad(seconds % 60, 2))\(fraction)Z"
    }

    /// Unix milliseconds of an instant ending in "Z"; finer fractions are cut. Nil when it is none.
    public static func parse(_ text: String) -> Int64? {
        let c = Array(text.utf8)
        func number(_ from: Int, _ length: Int) -> Int64? {
            guard from + length <= c.count else { return nil }
            var value: Int64 = 0
            for byte in c[from..<from + length] {
                guard byte >= 48, byte <= 57 else { return nil }
                value = value * 10 + Int64(byte - 48)
            }
            return value
        }
        guard c.count >= 20, c[c.count - 1] == UInt8(ascii: "Z"),
              c[4] == UInt8(ascii: "-"), c[7] == UInt8(ascii: "-"), c[10] == UInt8(ascii: "T"),
              c[13] == UInt8(ascii: ":"), c[16] == UInt8(ascii: ":"),
              let year = number(0, 4), let month = number(5, 2), let day = number(8, 2),
              let hour = number(11, 2), let minute = number(14, 2), let second = number(17, 2),
              (1...12).contains(month), (1...31).contains(day), hour < 24, minute < 60, second < 60
        else { return nil }
        var millis: Int64 = 0
        if c.count > 20 {
            let digits = c.count - 21
            guard c[19] == UInt8(ascii: "."), digits >= 1, digits <= 9, let fraction = number(20, digits) else {
                return nil
            }
            var scaled = fraction
            for _ in digits..<9 { scaled *= 10 }
            millis = scaled / 1_000_000
        }
        let y = month <= 2 ? year - 1 : year
        let era = floorDivide(y, 400)
        let yoe = y - era * 400
        let doy = (153 * (month > 2 ? month - 3 : month + 9) + 2) / 5 + day - 1
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
        let days = era * 146_097 + doe - 719_468
        return (days * 86_400 + hour * 3600 + minute * 60 + second) * 1000 + millis
    }

    private static func floorDivide(_ a: Int64, _ b: Int64) -> Int64 {
        a / b - (a % b < 0 ? 1 : 0)
    }
}
