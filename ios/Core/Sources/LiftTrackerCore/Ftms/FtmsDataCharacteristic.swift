// SPDX-License-Identifier: AGPL-3.0-or-later

/// The data characteristics of a fitness machine, in the order in which they are preferred. The bike is last.
public enum FtmsDataCharacteristic: CaseIterable, Sendable {
    case treadmill, elliptical, rower, stepClimber, stairClimber, bike

    public var uuid: String {
        switch self {
        case .treadmill: Ftms.treadmillData
        case .elliptical: Ftms.crossTrainerData
        case .rower: Ftms.rowerData
        case .stepClimber: Ftms.stepClimberData
        case .stairClimber: Ftms.stairClimberData
        case .bike: Ftms.indoorBikeData
        }
    }

    public var kind: MachineKind {
        switch self {
        case .treadmill: .treadmill
        case .elliptical: .elliptical
        case .rower: .rower
        case .stepClimber, .stairClimber: .climber
        case .bike: .bike
        }
    }

    /// Throws `MalformedFtmsData` for a value shorter than its flags say.
    public func parse(_ value: [UInt8]) throws -> MachineData {
        switch self {
        case .treadmill: try MachineData.parse(value)
        case .elliptical: try EllipticalData.parse(value)
        case .rower: try RowerData.parse(value)
        case .stepClimber: try StepClimberData.parse(value)
        case .stairClimber: try StairClimberData.parse(value)
        case .bike: try BikeData.parse(value)
        }
    }

    // Machine type bits of the advertised service data.
    private static let typeBits: [(kind: MachineKind, bits: UInt8)] = [
        (.treadmill, 0x01), (.elliptical, 0x02), (.rower, 0x10), (.climber, 0x0C), (.bike, 0x20),
    ]

    /// The kinds in the service data of the Fitness Machine service: a flags byte, then the type. The
    /// bytes of the type are OR-ed, because some machines swap them or send only one.
    public static func advertisedKinds(_ serviceData: [UInt8]?) -> [MachineKind] {
        let type = (serviceData ?? []).dropFirst().prefix(2).reduce(0, |)
        return typeBits.filter { type & $0.bits != 0 }.map(\.kind)
    }

    /// The characteristic to follow, given the `advertised` kinds and the characteristics the machine
    /// has (`present`, as lower-case UUIDs); nil when it has none of them.
    public static func choose(advertised: [MachineKind], present: Set<String>) -> FtmsDataCharacteristic? {
        let found = allCases.filter { present.contains($0.uuid) }
        for kind in advertised {
            if let match = found.first(where: { $0.kind == kind }) { return match }
        }
        return found.first
    }
}
