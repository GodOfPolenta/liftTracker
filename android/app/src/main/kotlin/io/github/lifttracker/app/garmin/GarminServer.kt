// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.garmin

import io.github.lifttracker.core.garmin.GarminHttp
import io.github.lifttracker.core.garmin.GarminProtocol
import io.github.lifttracker.core.garmin.GarminRead
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.withContext
import java.io.IOException
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket

private const val MAX_CONNECTIONS = 3
private const val BACKLOG = 4
private const val ACCEPT_PAUSE_MS = 500L
private const val MAX_DRAINED_BYTES = 128 * 1024

/** The HTTP server of `docs/garmin.md`, on the loopback address only. No Android types. */
class GarminServer private constructor(
    private val socket: ServerSocket,
    private val timeoutMs: Long,
) {
    val port: Int get() = socket.localPort

    /** Answers requests until cancelled or closed; [answer] is asked about those that passed the checks. */
    suspend fun serve(answer: suspend (GarminRead.Request) -> GarminReply) {
        val free = Semaphore(MAX_CONNECTIONS)
        coroutineScope {
            // Closing the socket is what ends a waiting accept.
            val closer =
                launch {
                    try {
                        awaitCancellation()
                    } finally {
                        close()
                    }
                }
            withContext(Dispatchers.IO) {
                while (!socket.isClosed) {
                    val client = accept()
                    if (client == null) {
                        delay(ACCEPT_PAUSE_MS)
                    } else if (free.tryAcquire()) {
                        launch {
                            try {
                                exchange(client, answer)
                            } finally {
                                free.release()
                            }
                        }
                    } else {
                        shut(client)
                    }
                }
            }
            closer.cancel()
        }
    }

    fun close() {
        try {
            socket.close()
        } catch (_: IOException) {
            // Nothing left to free.
        }
    }

    private fun accept(): Socket? =
        try {
            socket.accept()
        } catch (_: IOException) {
            null
        }

    /** One request and its answer. Whatever goes wrong only ends this connection. */
    @Suppress("TooGenericExceptionCaught") // A request must never crash the app.
    private suspend fun exchange(
        client: Socket,
        answer: suspend (GarminRead.Request) -> GarminReply,
    ) = coroutineScope {
        try {
            val read = within(client) { GarminHttp.read(client.getInputStream()) }
            val reply =
                when (read) {
                    null -> null
                    is GarminRead.Refused -> GarminReply(read.status)
                    is GarminRead.Request -> answer(read)
                }
            if (reply != null) {
                within(client) {
                    client.getOutputStream().write(GarminHttp.answer(reply.status, reply.body))
                    client.shutdownOutput()
                    // Closing with bytes unread would reset the connection and lose the answer.
                    if (read is GarminRead.Refused) drain(client)
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            // The other side went away, was too slow or sent what could not be handled.
        } finally {
            shut(client)
        }
    }

    /** Runs [block] and closes [client] under it when it takes too long, however the bytes trickle. */
    private suspend fun <T> within(
        client: Socket,
        block: () -> T,
    ): T =
        coroutineScope {
            val watchdog =
                launch(Dispatchers.IO) {
                    delay(timeoutMs)
                    shut(client)
                }
            try {
                withContext(Dispatchers.IO) { block() }
            } finally {
                watchdog.cancel()
            }
        }

    private fun drain(client: Socket) {
        val input = client.getInputStream()
        val buffer = ByteArray(GarminProtocol.MAX_HEAD_BYTES)
        var total = 0
        while (total < MAX_DRAINED_BYTES) {
            val count = input.read(buffer)
            if (count < 0) return
            total += count
        }
    }

    private fun shut(client: Socket) {
        try {
            client.close()
        } catch (_: IOException) {
            // Already gone.
        }
    }

    companion object {
        /** Null when the port cannot be had. [port] 0, for tests, takes a free one. */
        fun open(
            port: Int = GarminProtocol.PORT,
            timeoutMs: Long = GarminProtocol.REQUEST_TIMEOUT_MS,
        ): GarminServer? {
            var socket: ServerSocket? = null
            return try {
                socket = ServerSocket()
                // Lets it be opened again right after it was closed.
                socket.reuseAddress = true
                socket.bind(InetSocketAddress(InetAddress.getByName(GarminProtocol.ADDRESS), port), BACKLOG)
                GarminServer(socket, timeoutMs)
            } catch (_: IOException) {
                socket?.close()
                null
            }
        }
    }
}
