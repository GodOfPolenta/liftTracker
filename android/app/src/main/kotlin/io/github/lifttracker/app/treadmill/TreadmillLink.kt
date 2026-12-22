// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import com.juul.kable.Advertisement
import com.juul.kable.Peripheral
import com.juul.kable.State
import io.github.lifttracker.core.ftms.TreadmillData
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull

/** One treadmill the app can connect to, again and again. */
interface TreadmillLink {
    val name: String?

    /**
     * Connects, calls [onConnected] and then [onData] for every notification, and returns when
     * the link drops. Throws when it cannot connect.
     */
    suspend fun run(
        onConnected: () -> Unit,
        onData: (TreadmillData) -> Unit,
    )
}

class KableTreadmillLink(
    private val advertisement: Advertisement,
    override val name: String?,
) : TreadmillLink {
    override suspend fun run(
        onConnected: () -> Unit,
        onData: (TreadmillData) -> Unit,
    ) {
        val peripheral = Peripheral(advertisement)
        try {
            withTimeout(CONNECT_TIMEOUT_MS) { peripheral.connect() }
            coroutineScope {
                val data =
                    launch {
                        peripheral.treadmillData().collect { value -> parse(value)?.let(onData) }
                    }
                onConnected()
                peripheral.state.first { it is State.Disconnected }
                data.cancel()
            }
        } finally {
            withContext(NonCancellable) {
                withTimeoutOrNull(DISCONNECT_TIMEOUT_MS) { peripheral.disconnect() }
                peripheral.close()
            }
        }
    }

    /** A notification shorter than its flags say is dropped. */
    private fun parse(value: ByteArray): TreadmillData? =
        try {
            TreadmillData.parse(value)
        } catch (_: IllegalArgumentException) {
            null
        }

    private companion object {
        const val CONNECT_TIMEOUT_MS = 20_000L
        const val DISCONNECT_TIMEOUT_MS = 5_000L
    }
}
