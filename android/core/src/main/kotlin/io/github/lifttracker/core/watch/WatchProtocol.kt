// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

/** Constants of `docs/watch-protocol.md`, used by the phone and the watch. */
object WatchProtocol {
    const val SERVICE = "4ff20010-c796-44ac-b4b4-f42325e1e2ac"
    const val SNAPSHOT = "4ff20011-c796-44ac-b4b4-f42325e1e2ac"
    const val EVENTS = "4ff20012-c796-44ac-b4b4-f42325e1e2ac"
    const val CCCD = "00002902-0000-1000-8000-00805f9b34fb"

    const val SNAPSHOT_SCHEMA = "lifttracker.watch/1"
    const val EVENTS_SCHEMA = "lifttracker.watch-events/1"
    const val ROUTINES_SCHEMA = "lifttracker.watch-routines/1"
    const val HEART_SCHEMA = "lifttracker.watch-heart/1"
    const val LIVE_SCHEMA = "lifttracker.watch-live/1"

    /** Length of the watch id in the service data; as text it is twice as many hex digits. */
    const val WATCH_ID_BYTES = 6

    const val MTU = 247
    const val DEFAULT_MTU = 23
    const val ATT_HEADER = 3

    const val MAX_COMPRESSED_BYTES = 64 * 1024
    const val MAX_MESSAGE_BYTES = 512 * 1024

    const val FLAG_FIRST = 0x01
    const val FLAG_LAST = 0x02

    /** Longest frame for [mtu]: what one packet carries, and no more than the MTU the phone asks for. */
    fun maxFrame(mtu: Int): Int = mtu.coerceIn(DEFAULT_MTU, MTU) - ATT_HEADER
}
