// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// What a list of sessions shows, read back from the stored document.
public struct CardioHeader: Equatable, Sendable {
    public var id: String
    public var name: String
    public var startedAtMs: Int64
    public var summary: CardioSummary
    public var endedAtMs: Int64
    public var kind: MachineKind

    public init(
        id: String, name: String, startedAtMs: Int64, summary: CardioSummary, endedAtMs: Int64,
        kind: MachineKind = .treadmill
    ) {
        self.id = id
        self.name = name
        self.startedAtMs = startedAtMs
        self.summary = summary
        self.endedAtMs = endedAtMs
        self.kind = kind
    }
}

public struct CardioJsonError: Error, Equatable {}

/// The document of docs/data-model.md, "Cardio session", as sent with `PUT /api/v1/cardio/{id}`.
public enum CardioJson {
    public static let schema = "lifttracker.cardio/1"

    public static func encode(_ session: CardioSession) -> String {
        var fields: [(String, Node)] = [
            ("schema", .text(schema)),
            ("id", .text(session.id)),
            ("kind", .text(session.kind.rawValue)),
            ("name", .text(session.name)),
            ("started_at", .text(CardioInstant.string(session.startedAtMs))),
            ("ended_at", .text(CardioInstant.string(session.endedAtMs))),
            ("time_zone", .text(session.timeZone)),
            ("machine", .text(session.machine)),
            ("hr_source", .text(session.hrSource?.rawValue)),
        ]
        if let target = session.hrTarget {
            fields.append(("hr_target", .object([
                ("low_bpm", .int(Int64(target.lowBpm))),
                ("high_bpm", .int(Int64(target.highBpm))),
                ("max_incline_percent", .double(target.maxInclinePercent)),
            ])))
        }
        // Older servers refuse what they do not know: a treadmill document has none of the new fields.
        let others = session.kind != .treadmill
        fields += [
            ("summary", .object(summary(session.summary) + (others ? effortSummary(session.summary) : []))),
            ("samples", .object(samples(session.samples) + (others ? effortSamples(session.samples) : []))),
            ("notes", .null),
            ("updated_at", .text(CardioInstant.string(session.updatedAtMs))),
        ]
        return Node.object(fields).json
    }

    /// Throws `CardioJsonError` or a parsing error when `json` is not such a document.
    public static func header(_ json: String) throws -> CardioHeader {
        let parsed = try JSONSerialization.jsonObject(with: Data(json.utf8), options: [.fragmentsAllowed])
        guard let doc = parsed as? [String: Any],
              let summary = doc["summary"] as? [String: Any],
              let id = doc["id"] as? String,
              let startedAt = (doc["started_at"] as? String).flatMap(CardioInstant.parse),
              let endedAt = (doc["ended_at"] as? String).flatMap(CardioInstant.parse)
        else { throw CardioJsonError() }
        func number(_ key: String) -> Double? { (summary[key] as? NSNumber)?.doubleValue }
        return CardioHeader(
            id: id,
            name: doc["name"] as? String ?? "",
            startedAtMs: startedAt,
            summary: CardioSummary(
                durationS: number("duration_s").flatMap { Int64(exactly: $0.rounded(.towardZero)) } ?? 0,
                distanceM: number("distance_m"),
                avgSpeedMps: number("avg_speed_mps"),
                maxSpeedMps: number("max_speed_mps"),
                avgInclinePercent: number("avg_incline_percent"),
                elevationGainM: number("elevation_gain_m"),
                avgHrBpm: number("avg_hr_bpm"),
                maxHrBpm: number("max_hr_bpm"),
                energyKcal: number("energy_kcal").flatMap { Int(exactly: $0.rounded(.towardZero)) },
                avgCadencePerMin: number("avg_cadence_per_min"),
                avgPowerW: number("avg_power_w"),
                maxPowerW: number("max_power_w")
            ),
            endedAtMs: endedAt,
            kind: (doc["kind"] as? String).flatMap(MachineKind.init) ?? .treadmill
        )
    }

    private static func summary(_ s: CardioSummary) -> [(String, Node)] {
        [
            ("duration_s", .int(s.durationS)),
            ("distance_m", .double(s.distanceM)),
            ("avg_speed_mps", .double(s.avgSpeedMps)),
            ("max_speed_mps", .double(s.maxSpeedMps)),
            ("avg_incline_percent", .double(s.avgInclinePercent)),
            ("elevation_gain_m", .double(s.elevationGainM)),
            ("avg_hr_bpm", .double(s.avgHrBpm)),
            ("max_hr_bpm", .double(s.maxHrBpm)),
            ("energy_kcal", s.energyKcal.map { .int(Int64($0)) } ?? .null),
        ]
    }

    private static func samples(_ rows: [CardioSample]) -> [(String, Node)] {
        [
            ("t_s", .array(rows.map { .int(Int64($0.tS)) })),
            ("speed_mps", .array(rows.map { .double($0.speedMps) })),
            ("incline_percent", .array(rows.map { .double($0.inclinePercent) })),
            ("distance_m", .array(rows.map { .double($0.distanceM) })),
            ("hr_bpm", .array(rows.map { .double($0.hrBpm) })),
        ]
    }

    private static func effortSummary(_ s: CardioSummary) -> [(String, Node)] {
        [
            ("avg_cadence_per_min", s.avgCadencePerMin), ("avg_power_w", s.avgPowerW), ("max_power_w", s.maxPowerW),
        ].compactMap { name, value in value.map { (name, .double($0)) } }
    }

    /// The columns that have at least one value.
    private static func effortSamples(_ rows: [CardioSample]) -> [(String, Node)] {
        [
            ("cadence_per_min", rows.map(\.cadencePerMin)), ("power_w", rows.map(\.powerW)),
            ("resistance", rows.map(\.resistance)),
        ].compactMap { name, values in
            values.contains { $0 != nil } ? (name, .array(values.map { .double($0) })) : nil
        }
    }
}

/// Just enough JSON to write the fields in the contract's order.
private indirect enum Node {
    case null
    case string(String)
    case int(Int64)
    case number(Double)
    case array([Node])
    case object([(String, Node)])

    static func text(_ value: String?) -> Node { value.map(Node.string) ?? .null }

    static func double(_ value: Double?) -> Node {
        guard let value, value.isFinite else { return .null }
        return .number(value)
    }

    var json: String {
        switch self {
        case .null: "null"
        case let .string(value): Self.quoted(value)
        case let .int(value): String(value)
        case let .number(value): String(value)
        case let .array(values): "[" + values.map(\.json).joined(separator: ",") + "]"
        case let .object(fields):
            "{" + fields.map { Self.quoted($0.0) + ":" + $0.1.json }.joined(separator: ",") + "}"
        }
    }

    private static func quoted(_ value: String) -> String {
        var out = "\""
        for scalar in value.unicodeScalars {
            switch scalar {
            case "\"": out += "\\\""
            case "\\": out += "\\\\"
            case "\n": out += "\\n"
            case "\r": out += "\\r"
            case "\t": out += "\\t"
            case "\u{08}": out += "\\b"
            case "\u{0C}": out += "\\f"
            default:
                if scalar.value < 0x20 {
                    let hex = String(scalar.value, radix: 16)
                    out += "\\u" + String(repeating: "0", count: 4 - hex.count) + hex
                } else {
                    out.unicodeScalars.append(scalar)
                }
            }
        }
        return out + "\""
    }
}
