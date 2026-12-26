// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.ftms

/**
 * Bluetooth SIG Fitness Machine Service (FTMS) identifiers, as 128-bit UUID strings built
 * from the 16-bit assigned numbers.
 */
object Ftms {
    const val SERVICE = "00001826-0000-1000-8000-00805f9b34fb"
    const val FEATURE = "00002acc-0000-1000-8000-00805f9b34fb"
    const val TREADMILL_DATA = "00002acd-0000-1000-8000-00805f9b34fb"
    const val CROSS_TRAINER_DATA = "00002ace-0000-1000-8000-00805f9b34fb"
    const val STEP_CLIMBER_DATA = "00002acf-0000-1000-8000-00805f9b34fb"
    const val STAIR_CLIMBER_DATA = "00002ad0-0000-1000-8000-00805f9b34fb"
    const val ROWER_DATA = "00002ad1-0000-1000-8000-00805f9b34fb"
    const val INDOOR_BIKE_DATA = "00002ad2-0000-1000-8000-00805f9b34fb"
    const val SUPPORTED_RESISTANCE_RANGE = "00002ad6-0000-1000-8000-00805f9b34fb"
    const val TRAINING_STATUS = "00002ad3-0000-1000-8000-00805f9b34fb"
    const val SUPPORTED_SPEED_RANGE = "00002ad4-0000-1000-8000-00805f9b34fb"
    const val SUPPORTED_INCLINATION_RANGE = "00002ad5-0000-1000-8000-00805f9b34fb"
    const val CONTROL_POINT = "00002ad9-0000-1000-8000-00805f9b34fb"
    const val MACHINE_STATUS = "00002ada-0000-1000-8000-00805f9b34fb"

    // Not part of FTMS: the two services of cycling sensors.
    const val CYCLING_POWER_SERVICE = "00001818-0000-1000-8000-00805f9b34fb"
    const val CYCLING_POWER_MEASUREMENT = "00002a63-0000-1000-8000-00805f9b34fb"
    const val CYCLING_SPEED_CADENCE_SERVICE = "00001816-0000-1000-8000-00805f9b34fb"
    const val CSC_MEASUREMENT = "00002a5b-0000-1000-8000-00805f9b34fb"

    private const val SIG_BASE_SUFFIX = "-0000-1000-8000-00805f9b34fb"
    private const val SHORT_UUID_START = 4
    private const val SHORT_UUID_END = 8

    /** Human-readable names of the services and characteristics a fitness machine usually exposes. */
    private val knownNames =
        mapOf(
            "1800" to "Generic Access",
            "1801" to "Generic Attribute",
            "180a" to "Device Information",
            "180d" to "Heart Rate",
            "180f" to "Battery",
            "1816" to "Cycling Speed and Cadence",
            "1818" to "Cycling Power",
            "1826" to "Fitness Machine",
            "2a5b" to "CSC Measurement",
            "2a63" to "Cycling Power Measurement",
            "2a00" to "Device Name",
            "2a19" to "Battery Level",
            "2a24" to "Model Number",
            "2a25" to "Serial Number",
            "2a26" to "Firmware Revision",
            "2a27" to "Hardware Revision",
            "2a28" to "Software Revision",
            "2a29" to "Manufacturer Name",
            "2a37" to "Heart Rate Measurement",
            "2acc" to "Fitness Machine Feature",
            "2acd" to "Treadmill Data",
            "2ace" to "Cross Trainer Data",
            "2acf" to "Step Climber Data",
            "2ad0" to "Stair Climber Data",
            "2ad1" to "Rower Data",
            "2ad2" to "Indoor Bike Data",
            "2ad3" to "Training Status",
            "2ad4" to "Supported Speed Range",
            "2ad5" to "Supported Inclination Range",
            "2ad6" to "Supported Resistance Level Range",
            "2ad9" to "Fitness Machine Control Point",
            "2ada" to "Fitness Machine Status",
        )

    /** Name of a standard service or characteristic, or null when it is not a known SIG UUID. */
    fun nameOf(uuid: String): String? {
        val lower = uuid.lowercase()
        if (!lower.endsWith(SIG_BASE_SUFFIX)) return null
        return knownNames[lower.substring(SHORT_UUID_START, SHORT_UUID_END)]
    }
}
