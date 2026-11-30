// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.recording

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** `meta.json` of a sensor recording (`docs/recording-format.md`). */
@Serializable
data class RecordingMeta(
    @SerialName("format_version") val formatVersion: Int = FORMAT_VERSION,
    @SerialName("recording_id") val recordingId: String,
    @SerialName("created_by") val createdBy: CreatedBy,
    @SerialName("phone_clock") val phoneClock: PhoneClock,
    @SerialName("sensor_config") val sensorConfig: String,
    val sensors: List<RecordedSensor>,
    val setup: Map<String, Double> = emptyMap(),
    val planned: List<PlannedEntry> = emptyList(),
    val stats: RecordingStats = RecordingStats(),
) {
    companion object {
        const val FORMAT_VERSION = 1
    }
}

@Serializable
data class CreatedBy(
    val app: String,
    val version: String,
)

@Serializable
data class PhoneClock(
    @SerialName("monotonic_start_ns") val monotonicStartNs: Long,
    @SerialName("wall_clock_start") val wallClockStart: String,
)

@Serializable
data class RecordedSensor(
    @SerialName("hardware_id") val hardwareId: String,
    val name: String,
    val role: String,
    @SerialName("firmware_version") val firmwareVersion: String,
    @SerialName("protocol_version") val protocolVersion: Int,
    val config: SensorConfigValues,
    val calibration: Calibration = Calibration(),
    val mounting: Mounting,
)

@Serializable
data class SensorConfigValues(
    @SerialName("rate_hz") val rateHz: Int,
    @SerialName("accel_range_g") val accelRangeG: Int,
    @SerialName("gyro_range_dps") val gyroRangeDps: Int,
    @SerialName("dlpf_hz") val dlpfHz: Int,
    @SerialName("samples_per_packet") val samplesPerPacket: Int,
)

@Serializable
data class Calibration(
    @SerialName("accel_offset") val accelOffset: List<Int> = listOf(0, 0, 0),
    @SerialName("gyro_offset") val gyroOffset: List<Int> = listOf(0, 0, 0),
)

@Serializable
data class Mounting(
    val implement: String,
    val position: String,
)

@Serializable
data class PlannedEntry(
    val exercise: String,
    @SerialName("load_kg") val loadKg: Double? = null,
    @SerialName("load_mode") val loadMode: String? = null,
    val reps: Int? = null,
)

@Serializable
data class RecordingStats(
    @SerialName("packets_received") val packetsReceived: Long = 0,
    @SerialName("packets_lost") val packetsLost: Long = 0,
    @SerialName("samples_lost") val samplesLost: Long = 0,
)

/** One `TIME_SYNC` exchange, a line of `sync/<hardware_id>.jsonl`. */
@Serializable
data class SyncLine(
    @SerialName("t0_ns") val t0Ns: Long,
    @SerialName("t1_ns") val t1Ns: Long,
    val token: Long,
    @SerialName("sensor_time_us") val sensorTimeUs: Long,
)

/** A line of `status/<hardware_id>.jsonl`. */
@Serializable
data class StatusLine(
    @SerialName("rx_ns") val rxNs: Long,
    val state: String,
    @SerialName("battery_mv") val batteryMv: Int,
    val flags: Int,
    @SerialName("fifo_overflows") val fifoOverflows: Long,
)
