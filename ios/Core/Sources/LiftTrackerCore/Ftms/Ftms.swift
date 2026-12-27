// SPDX-License-Identifier: AGPL-3.0-or-later

/// Bluetooth SIG Fitness Machine Service (FTMS) identifiers, as 128-bit UUID strings built
/// from the 16-bit assigned numbers.
public enum Ftms {
    public static let service = "00001826-0000-1000-8000-00805f9b34fb"
    public static let feature = "00002acc-0000-1000-8000-00805f9b34fb"
    public static let treadmillData = "00002acd-0000-1000-8000-00805f9b34fb"
    public static let crossTrainerData = "00002ace-0000-1000-8000-00805f9b34fb"
    public static let stepClimberData = "00002acf-0000-1000-8000-00805f9b34fb"
    public static let stairClimberData = "00002ad0-0000-1000-8000-00805f9b34fb"
    public static let rowerData = "00002ad1-0000-1000-8000-00805f9b34fb"
    public static let indoorBikeData = "00002ad2-0000-1000-8000-00805f9b34fb"
    public static let trainingStatus = "00002ad3-0000-1000-8000-00805f9b34fb"
    public static let supportedSpeedRange = "00002ad4-0000-1000-8000-00805f9b34fb"
    public static let supportedInclinationRange = "00002ad5-0000-1000-8000-00805f9b34fb"
    public static let supportedResistanceRange = "00002ad6-0000-1000-8000-00805f9b34fb"
    public static let controlPoint = "00002ad9-0000-1000-8000-00805f9b34fb"
    public static let machineStatus = "00002ada-0000-1000-8000-00805f9b34fb"

    // Not part of FTMS: the two services of cycling sensors.
    public static let cyclingPowerService = "00001818-0000-1000-8000-00805f9b34fb"
    public static let cyclingPowerMeasurement = "00002a63-0000-1000-8000-00805f9b34fb"
    public static let cyclingSpeedCadenceService = "00001816-0000-1000-8000-00805f9b34fb"
    public static let cscMeasurement = "00002a5b-0000-1000-8000-00805f9b34fb"

    private static let sigBaseSuffix = "-0000-1000-8000-00805f9b34fb"

    /// Human-readable names of the services and characteristics a fitness machine usually exposes.
    private static let knownNames: [String: String] = [
        "1800": "Generic Access",
        "1801": "Generic Attribute",
        "180a": "Device Information",
        "180d": "Heart Rate",
        "180f": "Battery",
        "1816": "Cycling Speed and Cadence",
        "1818": "Cycling Power",
        "1826": "Fitness Machine",
        "2a00": "Device Name",
        "2a19": "Battery Level",
        "2a24": "Model Number",
        "2a25": "Serial Number",
        "2a26": "Firmware Revision",
        "2a27": "Hardware Revision",
        "2a28": "Software Revision",
        "2a29": "Manufacturer Name",
        "2a37": "Heart Rate Measurement",
        "2a5b": "CSC Measurement",
        "2a63": "Cycling Power Measurement",
        "2acc": "Fitness Machine Feature",
        "2acd": "Treadmill Data",
        "2ace": "Cross Trainer Data",
        "2acf": "Step Climber Data",
        "2ad0": "Stair Climber Data",
        "2ad1": "Rower Data",
        "2ad2": "Indoor Bike Data",
        "2ad3": "Training Status",
        "2ad4": "Supported Speed Range",
        "2ad5": "Supported Inclination Range",
        "2ad6": "Supported Resistance Level Range",
        "2ad9": "Fitness Machine Control Point",
        "2ada": "Fitness Machine Status",
    ]

    /// Name of a standard service or characteristic, or nil when it is not a known SIG UUID.
    public static func nameOf(_ uuid: String) -> String? {
        let lower = uuid.lowercased()
        guard lower.hasSuffix(sigBaseSuffix) else { return nil }
        return knownNames[String(lower.dropFirst(4).prefix(4))]
    }
}
