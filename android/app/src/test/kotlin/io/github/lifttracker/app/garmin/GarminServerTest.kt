// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.garmin

import io.github.lifttracker.core.garmin.GarminStatus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.net.Socket

class GarminServerTest {
    private fun request(
        body: String,
        host: String = "127.0.0.1:28761",
    ) = "POST /garmin/1 HTTP/1.1\r\nHost: $host\r\nX-LiftTracker-Key: k\r\n" +
        "Content-Length: ${body.length}\r\n\r\n$body"

    /** Sends [text] and reads until the server closes. */
    private fun send(
        port: Int,
        text: String,
    ): String =
        Socket("127.0.0.1", port).use { socket ->
            socket.soTimeout = 5_000
            socket.getOutputStream().write(text.encodeToByteArray())
            socket.getInputStream().readBytes().decodeToString()
        }

    private fun serving(
        timeoutMs: Long = 5_000,
        test: (Int) -> Unit,
    ) = runBlocking {
        val server = GarminServer.open(0, timeoutMs)!!
        val job =
            launch(Dispatchers.Default) {
                server.serve { GarminReply(GarminStatus.OK, """{"got":${it.body.decodeToString()}}""") }
            }
        withContext(Dispatchers.IO) { test(server.port) }
        // Cancelling closes the socket, which ends the waiting accept.
        withTimeout(5_000) { job.cancelAndJoin() }
    }

    @Test
    fun `a round trip over the loopback, one request per connection`() =
        serving { port ->
            repeat(5) {
                assertEquals(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 9\r\n" +
                        "Connection: close\r\n\r\n{\"got\":$it}",
                    send(port, request("$it")),
                )
            }
        }

    @Test
    fun `refusals arrive even with a body not read`() =
        serving { port ->
            assertTrue(send(port, request("x".repeat(20_000), "example.org")).startsWith("HTTP/1.1 400 "))
        }

    @Test
    fun `a request that trickles in is cut off as a whole`() =
        serving(timeoutMs = 500) { port ->
            Socket("127.0.0.1", port).use { socket ->
                socket.soTimeout = 5_000
                val start = System.nanoTime()
                // A byte more often than the limit, for longer than it.
                try {
                    repeat(30) {
                        socket.getOutputStream().write('P'.code)
                        Thread.sleep(100)
                    }
                } catch (_: IOException) {
                    // Closed by the server, as it should.
                }
                val answer = runCatching { socket.getInputStream().read() }.getOrDefault(-1)
                assertEquals(-1, answer)
                assertTrue((System.nanoTime() - start) / 1_000_000 < 5_000)
            }
        }

    @Test
    fun `a taken port is told apart`() {
        val first = GarminServer.open(0)!!
        assertNull(GarminServer.open(first.port))
        first.close()
    }
}
