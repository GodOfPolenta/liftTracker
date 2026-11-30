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
    const val TRAINING_STATUS = "00002ad3-0000-1000-8000-00805f9b34fb"
    const val SUPPORTED_SPEED_RANGE = "00002ad4-0000-1000-8000-00805f9b34fb"
    const val SUPPORTED_INCLINATION_RANGE = "00002ad5-0000-1000-8000-00805f9b34fb"
    const val CONTROL_POINT = "00002ad9-0000-1000-8000-00805f9b34fb"
    const val MACHINE_STATUS = "00002ada-0000-1000-8000-00805f9b34fb"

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
            "1826" to "Fitness Machine",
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
            "2ad3" to "Training Status",
            "2ad4" to "Supported Speed Range",
            "2ad5" to "Supported Inclination Range",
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
