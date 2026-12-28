// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A stretch of upward speed, in rows; `end` is the first row after it.
struct Rise {
    let start: Int
    let end: Int
    let stroke: Double
}

/// The steps 1 to 3 of `docs/push-speed.md`.
enum PushChoice {
    private static let rate = Double(PushMeter.rateHz)
    private static let minReps = 3
    private static let smoothSamples = 3
    private static let maxAcceleration = 5.0
    private static let baselineSamples = 101
    private static let minStrokeM = 0.08
    private static let minPeakMps = 0.18
    private static let edge = 0.1
    private static let maxStartGapS = 14.0
    private static let postureSamples = 9
    private static let posturePasses = 3
    private static let postureOffset = 5
    private static let tempoWeight = 0.5
    private static let ageWeight = 0.003
    private static let shortStrokeM = 0.25
    private static let shortWeight = 0.5
    private static let postureWeight = 0.25
    private static let maxCost = 0.7

    /// The run of `reps` rises that looks most like a set; `rows` holds one array per axis.
    static func choose(_ rows: [[Double]], reps: Int) -> [Rise] {
        if reps < minReps || rows[0].count < baselineSamples { return [] }
        let found = rises(verticalSpeed(rows))
        if found.count < reps { return [] }
        let posture = rows.map { axis in
            (0..<posturePasses).reduce(axis) { line, _ in movingAverage(line, postureSamples) }
        }
        var best: [Rise] = []
        var bestCost = maxCost
        for i in 0...(found.count - reps) {
            let chosen = Array(found[i..<(i + reps)])
            let c = cost(chosen, posture)
            if c < bestCost {
                best = chosen
                bestCost = c
            }
        }
        return best
    }

    /// The length of the acceleration minus gravity, whatever the wrist's posture, integrated without drift.
    private static func verticalSpeed(_ rows: [[Double]]) -> [Double] {
        let (x, y, z) = (rows[0], rows[1], rows[2])
        let size = movingAverage(x.indices.map { (x[$0] * x[$0] + y[$0] * y[$0] + z[$0] * z[$0]).squareRoot() },
                                 smoothSamples)
        let gravity = median(size)
        var v = 0.0
        let speed = size.map { value -> Double in
            v += min(max(value - gravity, -maxAcceleration), maxAcceleration) / rate
            return v
        }
        let base = movingAverage(movingAverage(speed, baselineSamples), baselineSamples)
        return zip(speed, base).map { $0 - $1 }
    }

    /// Stretches of upward speed, without their slow ends, that are long and fast enough.
    private static func rises(_ speed: [Double]) -> [Rise] {
        var out: [Rise] = []
        var i = 0
        while i < speed.count {
            var end = i
            while end < speed.count && speed[end] > 0 { end += 1 }
            if end > i, let found = rise(speed, i, end) { out.append(found) }
            i = max(end, i + 1)
        }
        return out
    }

    /// The rise within the positive stretch from `from` to before `to`, or nil when too small.
    private static func rise(_ speed: [Double], _ from: Int, _ to: Int) -> Rise? {
        var top = from
        for k in from..<to where speed[k] > speed[top] { top = k }
        let limit = edge * speed[top]
        var a = top
        var b = top + 1
        while a > from && speed[a - 1] > limit { a -= 1 }
        while b < to && speed[b] > limit { b += 1 }
        let stroke = speed[a..<b].reduce(0, +) / rate
        return stroke > minStrokeM && speed[top] > minPeakMps ? Rise(start: a, end: b, stroke: stroke) : nil
    }

    /// How little these look like the reps of one set; infinite when two are too far apart.
    private static func cost(_ chosen: [Rise], _ posture: [[Double]]) -> Double {
        let rows = posture[0].count
        let gaps = zip(chosen, chosen.dropFirst()).map { Double($1.start - $0.start) / rate }
        if gaps.contains(where: { $0 > maxStartGapS }) { return .infinity }
        let strokes = chosen.map(\.stroke)
        let stroke = mean(strokes)
        let starts = spread(posture, chosen.map { max(0, $0.start - postureOffset) })
        let ends = spread(posture, chosen.map { min(rows - 1, $0.end + postureOffset) })
        var total = deviation(strokes) / stroke
        total += tempoWeight * deviation(gaps) / mean(gaps)
        total += ageWeight * Double(rows - chosen[chosen.count - 1].end) / rate
        total += shortWeight * max(0, shortStrokeM - stroke) / shortStrokeM
        total += postureWeight * (starts + ends) / 2
        return total
    }

    /// Mean distance of the wrist's posture at these rows from their median posture, in m/s².
    private static func spread(_ posture: [[Double]], _ at: [Int]) -> Double {
        let middle = posture.map { axis in median(at.map { axis[$0] }) }
        return mean(at.map { i in
            zip(posture, middle).reduce(0.0) { total, axis in
                let d = axis.0[i] - axis.1
                return total + d * d
            }.squareRoot()
        })
    }

    /// Centred; the first and last value are repeated beyond the ends.
    private static func movingAverage(_ values: [Double], _ width: Int) -> [Double] {
        let half = width / 2
        func padded(_ i: Int) -> Double { values[min(max(i - half, 0), values.count - 1)] }
        var total = 0.0
        for i in 0..<width { total += padded(i) }
        var out = [total / Double(width)]
        out.reserveCapacity(values.count)
        for i in width..<(values.count + 2 * half) {
            total += padded(i) - padded(i - width)
            out.append(total / Double(width))
        }
        return out
    }

    private static func median(_ values: [Double]) -> Double {
        let sorted = values.sorted()
        let middle = sorted.count / 2
        return sorted.count % 2 == 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
    }

    private static func mean(_ values: [Double]) -> Double { values.reduce(0, +) / Double(values.count) }

    /// Standard deviation of the whole population.
    private static func deviation(_ values: [Double]) -> Double {
        let middle = mean(values)
        return mean(values.map { ($0 - middle) * ($0 - middle) }).squareRoot()
    }
}
