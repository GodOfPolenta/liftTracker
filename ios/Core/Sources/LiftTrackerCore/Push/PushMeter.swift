// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// One way up; `startS` is on the clock of the samples.
public struct Push: Equatable, Sendable {
    public var startS: Double
    public var durationS: Double
    public var strokeM: Double

    public init(startS: Double, durationS: Double, strokeM: Double) {
        self.startS = startS
        self.durationS = durationS
        self.strokeM = strokeM
    }
}

/// Speed of the pushes of a barbell set from the wrist (`docs/push-speed.md`), the same as `push_speed.py` and
/// `PushMeter.kt`. Takes acceleration samples one at a time, in time order, and keeps the last 180 seconds.
/// Neither the direction of the axes nor their sign matters. Not thread safe.
public struct PushMeter {
    static let rateHz = 25
    private static let maxRows = 180 * rateHz
    private static let maxGapRows = 0.5 * Double(rateHz)

    /// Ring of rows, one array per axis.
    private var ring = [[Double]](repeating: [Double](repeating: 0, count: maxRows), count: 3)
    private var head = 0
    private var size = 0
    private var lastBin: Int64 = 0
    private var bin: Int64 = 0
    private var sum = (x: 0.0, y: 0.0, z: 0.0)
    /// Samples in `bin`; 0 before the first one.
    private var n = 0

    public init() {}

    public mutating func clear() {
        head = 0
        size = 0
        n = 0
    }

    /// Acceleration with gravity, in m/s², on the watch's axes.
    public mutating func add(tS: Double, x: Double, y: Double, z: Double) {
        guard let index = Int64(exactly: (tS * Double(Self.rateHz)).rounded(.down)) else { return }
        if n > 0 && index < bin { return }
        if n == 0 || index != bin {
            closeBin()
            bin = index
            sum = (0, 0, 0)
            n = 0
        }
        sum.x += x
        sum.y += y
        sum.z += z
        n += 1
    }

    /// The pushes of the set of `reps` just done, first to last; empty when they are not clear.
    public func pushes(reps: Int) -> [Push] {
        let rows = ring.map { axis in (0..<size).map { axis[(head + $0) % Self.maxRows] } }
        let first = lastBin - Int64(size) + 1
        let rate = Double(Self.rateHz)
        return PushChoice.choose(rows, reps: reps).map {
            Push(startS: Double(first + Int64($0.start)) / rate, durationS: Double($0.end - $0.start) / rate,
                 strokeM: $0.stroke)
        }
    }

    private mutating func closeBin() {
        if n == 0 { return }
        let count = Double(n)
        let row = [sum.x / count, sum.y / count, sum.z / count]
        if size > 0 {
            let gap = bin - lastBin
            if Double(gap) > Self.maxGapRows {
                head = 0
                size = 0
            } else {
                fill(Int(gap), row)
            }
        }
        append(row)
        lastBin = bin
    }

    /// The empty bins before the one of `row`, by linear interpolation.
    private mutating func fill(_ gap: Int, _ row: [Double]) {
        if gap < 2 { return }
        let last = (head + size - 1) % Self.maxRows
        let from = ring.map { $0[last] }
        for i in 1..<gap {
            append(zip(from, row).map { a, b in a + (b - a) * Double(i) / Double(gap) })
        }
    }

    private mutating func append(_ row: [Double]) {
        let at = (head + size) % Self.maxRows
        for axis in 0..<3 { ring[axis][at] = row[axis] }
        if size < Self.maxRows { size += 1 } else { head = (head + 1) % Self.maxRows }
    }
}
