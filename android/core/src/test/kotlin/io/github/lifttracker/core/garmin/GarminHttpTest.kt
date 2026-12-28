// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class GarminHttpTest {
    private fun request(
        line: String = "POST /garmin/1 HTTP/1.1",
        headers: List<String> = listOf("Host: 127.0.0.1:28761", "Content-Length: 2", "X-LiftTracker-Key: abc"),
        body: String = "{}",
    ) = GarminHttp.read("$line\r\n${headers.joinToString("") { "$it\r\n" }}\r\n$body".byteInputStream())

    private fun status(read: GarminRead?) = (read as GarminRead.Refused).status.code

    private fun with(vararg more: String) = listOf("Host: 127.0.0.1:28761", "Content-Length: 2") + more

    @Test
    fun `a request is read with its key and body`() {
        val read = request() as GarminRead.Request
        assertEquals("abc", read.key)
        assertEquals("{}", read.body.decodeToString())
    }

    @Test
    fun `header names are not case sensitive`() {
        val headers = listOf("HOST: 127.0.0.1:28761", "content-length:2", "x-lifttracker-KEY:  abc ")
        assertEquals("abc", (request(headers = headers) as GarminRead.Request).key)
    }

    @Test
    fun `another host and any origin are refused`() {
        listOf("Host: localhost:28761", "Host: 127.0.0.1", "Host: example.org:28761").forEach {
            assertEquals(400, status(request(headers = listOf(it, "Content-Length: 2"))), it)
        }
        assertEquals(400, status(request(headers = listOf("Content-Length: 2"))))
        assertEquals(400, status(request(headers = with("Origin: https://example.org"))))
        assertEquals(400, status(request(headers = with("origin: null"))))
        assertEquals(400, status(request(headers = with("Host: 127.0.0.1:28761"))))
    }

    @Test
    fun `another path or method`() {
        assertEquals(404, status(request(line = "POST /garmin/2 HTTP/1.1")))
        assertEquals(404, status(request(line = "GET / HTTP/1.1")))
        assertEquals(405, status(request(line = "GET /garmin/1 HTTP/1.1")))
        assertEquals(405, status(request(line = "OPTIONS /garmin/1 HTTP/1.1")))
        assertEquals(400, status(request(line = "nonsense")))
    }

    @Test
    fun `the body needs a length, within the limit, and no chunks`() {
        val host = "Host: 127.0.0.1:28761"
        assertEquals(400, status(request(headers = listOf(host))))
        assertEquals(400, status(request(headers = listOf(host, "Content-Length: -1"))))
        assertEquals(400, status(request(headers = with("Transfer-Encoding: chunked"))))
        assertEquals(413, status(request(headers = listOf(host, "Content-Length: 65537"))))
        assertEquals(413, status(request(headers = listOf(host, "Content-Length: 99999999999999999999"))))
        // Shorter than announced.
        assertEquals(400, status(request(headers = listOf(host, "Content-Length: 3"))))
        val largest = "x".repeat(65536)
        val read = request(headers = listOf(host, "Content-Length: 65536"), body = largest)
        assertEquals(65536, (read as GarminRead.Request).body.size)
    }

    @Test
    fun `a head too long, or none`() {
        assertEquals(413, status(request(headers = listOf("X-Long: ${"a".repeat(9000)}"))))
        assertNull(GarminHttp.read("POST /garmin/1 HT".byteInputStream()))
        assertNull(GarminHttp.read("".byteInputStream()))
    }

    @Test
    fun `answers have a length and close`() {
        // The length counts bytes, not characters.
        assertEquals(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 10\r\n" +
                "Connection: close\r\n\r\n{\"v\":\"è\"}",
            GarminHttp.answer(GarminStatus.OK, "{\"v\":\"è\"}").decodeToString(),
        )
        assertEquals(
            "HTTP/1.1 403 Forbidden\r\nContent-Type: application/json\r\nContent-Length: 2\r\n" +
                "Connection: close\r\n\r\n{}",
            GarminHttp.answer(GarminStatus.FORBIDDEN).decodeToString(),
        )
    }
}
