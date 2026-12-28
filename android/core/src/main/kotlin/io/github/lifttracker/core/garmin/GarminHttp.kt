// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream

/** A status of `docs/garmin.md`. */
enum class GarminStatus(
    val code: Int,
    val reason: String,
) {
    OK(200, "OK"),
    BAD_REQUEST(400, "Bad Request"),
    FORBIDDEN(403, "Forbidden"),
    NOT_FOUND(404, "Not Found"),
    METHOD_NOT_ALLOWED(405, "Method Not Allowed"),
    TOO_LARGE(413, "Content Too Large"),
    UNAVAILABLE(503, "Service Unavailable"),
}

/** What [GarminHttp.read] made of the bytes. */
sealed interface GarminRead {
    /** A request to `/garmin/1` that passed every check but the key and the body. */
    class Request(
        /** As sent; not checked. */
        val key: String?,
        val body: ByteArray,
    ) : GarminRead

    class Refused(
        val status: GarminStatus,
    ) : GarminRead
}

/** Just enough HTTP/1.1 for the one request of the watch: no chunks, one request per connection. */
object GarminHttp {
    private const val END_OF_HEAD = "\r\n\r\n"

    /** Method, path and version. */
    private const val REQUEST_LINE_PARTS = 3

    /** Null when the connection ended before a whole head, so there is nobody to answer. */
    fun read(input: InputStream): GarminRead? {
        val head = ByteArrayOutputStream()
        var matched = 0
        while (matched < END_OF_HEAD.length) {
            if (head.size() >= GarminProtocol.MAX_HEAD_BYTES) return refused(GarminStatus.TOO_LARGE)
            val byte = input.read()
            if (byte < 0) return null
            head.write(byte)
            matched =
                when (byte.toChar()) {
                    END_OF_HEAD[matched] -> matched + 1
                    END_OF_HEAD[0] -> 1
                    else -> 0
                }
        }
        val lines = head.toString(Charsets.ISO_8859_1.name()).removeSuffix(END_OF_HEAD).split("\r\n")
        return check(lines, input)
    }

    /** The whole answer. Errors have a body too: a watch may not report the status of an empty one. */
    fun answer(
        status: GarminStatus,
        body: String = "{}",
    ): ByteArray {
        val bytes = body.encodeToByteArray()
        val head =
            "HTTP/1.1 ${status.code} ${status.reason}\r\n" +
                "Content-Type: application/json\r\n" +
                "Content-Length: ${bytes.size}\r\n" +
                "Connection: close\r\n\r\n"
        return head.encodeToByteArray() + bytes
    }

    private fun check(
        lines: List<String>,
        input: InputStream,
    ): GarminRead {
        val request = lines.first().split(' ')
        val headers = headers(lines.drop(1))
        return when {
            request.size != REQUEST_LINE_PARTS || !request[2].startsWith("HTTP/1.") || headers == null ->
                refused(GarminStatus.BAD_REQUEST)
            headers["host"] != GarminProtocol.HOST || "origin" in headers -> refused(GarminStatus.BAD_REQUEST)
            request[1] != GarminProtocol.PATH -> refused(GarminStatus.NOT_FOUND)
            request[0] != "POST" -> refused(GarminStatus.METHOD_NOT_ALLOWED)
            else -> body(headers, input)
        }
    }

    /** By lower case name; null when a line is no header or a name that matters here comes twice. */
    private fun headers(lines: List<String>): Map<String, String>? {
        val single = setOf("host", "origin", "content-length", GarminProtocol.KEY_HEADER.lowercase())
        val headers = HashMap<String, String>()
        for (line in lines) {
            val colon = line.indexOf(':')
            if (colon <= 0) return null
            val name = line.substring(0, colon).lowercase()
            if (name != name.trim() || (name in single && name in headers)) return null
            headers[name] = line.substring(colon + 1).trim()
        }
        return headers
    }

    private fun body(
        headers: Map<String, String>,
        input: InputStream,
    ): GarminRead {
        val length = headers["content-length"]?.takeIf { text -> text.isNotEmpty() && text.all { it in '0'..'9' } }
        if (length == null || "transfer-encoding" in headers) return refused(GarminStatus.BAD_REQUEST)
        val size = length.toIntOrNull()
        if (size == null || size > GarminProtocol.MAX_BODY_BYTES) return refused(GarminStatus.TOO_LARGE)
        val body = ByteArray(size)
        var read = 0
        while (read < size) {
            val count =
                try {
                    input.read(body, read, size - read)
                } catch (_: IOException) {
                    -1
                }
            if (count < 0) return refused(GarminStatus.BAD_REQUEST)
            read += count
        }
        return GarminRead.Request(headers[GarminProtocol.KEY_HEADER.lowercase()], body)
    }

    private fun refused(status: GarminStatus) = GarminRead.Refused(status)
}
