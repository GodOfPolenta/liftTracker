// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sensor

/** Constants of the liftTracker sensor BLE protocol (`docs/ble-protocol.md`). */
object SensorProtocol {
    const val PROTOCOL_VERSION = 1

    const val SERVICE = "4ff20001-c796-44ac-b4b4-f42325e1e2ac"
    const val DATA = "4ff20002-c796-44ac-b4b4-f42325e1e2ac"
    const val CONTROL = "4ff20003-c796-44ac-b4b4-f42325e1e2ac"
    const val STATUS = "4ff20004-c796-44ac-b4b4-f42325e1e2ac"

    /** Client Characteristic Configuration descriptor, used to enable notifications. */
    const val CCCD = "00002902-0000-1000-8000-00805f9b34fb"

    const val HEADER_SIZE = 8
    const val SAMPLE_SIZE = 16
    const val MAX_SAMPLES_PER_PACKET = 14
    const val RESPONSE_FLAG = 0x80

    /** Full-scale ranges the watch reports its samples in. */
    const val ACCEL_RANGE_G = 16
    const val GYRO_RANGE_DPS = 2000
    const val G0 = 9.80665
    const val COUNTS_FULL_SCALE = 32768.0
}

object Opcode {
    const val START_STREAM = 0x01
    const val STOP_STREAM = 0x02
    const val SET_CONFIG = 0x03
    const val GET_CONFIG = 0x04
    const val CALIBRATE = 0x05
    const val RESET_CALIBRATION = 0x06
    const val SET_ROLE = 0x07
    const val IDENTIFY = 0x08
    const val TIME_SYNC = 0x09
    const val REBOOT = 0x0A
}

object ResultCode {
    const val OK = 0x00
    const val UNKNOWN_OPCODE = 0x01
    const val INVALID_PARAMETER = 0x02
    const val BUSY = 0x03
    const val NOT_ALLOWED = 0x04
    const val HARDWARE_ERROR = 0x05
}

/** Role values of `SET_ROLE` and `status.role`. */
object RoleCode {
    const val UNASSIGNED = 0
    const val CENTER = 1
    const val LEFT = 2
    const val RIGHT = 3
    const val LEFT_HAND = 4
    const val RIGHT_HAND = 5
    const val IMPLEMENT = 6
    const val LEFT_WRIST = 7
    const val RIGHT_WRIST = 8

    fun isValid(code: Int) = code in UNASSIGNED..RIGHT_WRIST
}

/** `status.state` values. */
object SensorState {
    const val IDLE = 0
    const val STREAMING = 1
    const val CALIBRATING = 2
    const val ERROR = 3
}

/** `status.device_kind` values. */
object DeviceKind {
    const val ESP32 = 0
    const val WATCH = 1
}
