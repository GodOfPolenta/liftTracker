// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.sync

import io.github.lifttracker.core.sync.ClaimResult
import io.github.lifttracker.core.sync.ConnectionStatus
import io.github.lifttracker.core.sync.PairingClaim
import io.github.lifttracker.core.sync.UploadRules
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** Result of a call: the HTTP status, or null when the server could not be reached. */
data class HttpResult(
    val code: Int?,
    /** Response body, only read when the caller asked for it; of an error answer only for the pairing claim. */
    val body: String? = null,
)

/** Minimal client of docs/api.md on HttpURLConnection. Nothing here logs or puts the token in a message. */
open class ServerApi {
    suspend fun testConnection(config: ServerConfig): Pair<ConnectionStatus, Int?> {
        val code = request(config, "GET", "/api/v1/workouts?limit=1").code
        return when (code) {
            null -> ConnectionStatus.UNREACHABLE to null
            else -> UploadRules.connectionStatus(code) to code
        }
    }

    /** Trades a pairing code for a token; the only call without one. Neither is logged. */
    suspend fun claimPairing(
        url: String,
        code: String,
        label: String,
    ): ClaimResult {
        val result =
            request(
                ServerConfig(url, token = ""),
                "POST",
                PairingClaim.PATH,
                contentType = "application/json",
                body = PairingClaim.requestBody(code, label).toByteArray(Charsets.UTF_8),
                readBody = true,
                readError = true,
            )
        return PairingClaim.read(result.code, result.body)
    }

    suspend fun putRecording(
        config: ServerConfig,
        recordingId: String,
        file: File,
        sha256: String,
        workoutId: String?,
    ): HttpResult =
        request(
            config,
            "PUT",
            "/api/v1/recordings/$recordingId",
            contentType = "application/zip",
            headers = listOfNotNull("X-Sha256" to sha256, workoutId?.let { "X-Workout-Id" to it }).toMap(),
            file = file,
        )

    /** `GET /api/v1/workouts?limit=500`: the body is the list JSON. */
    open suspend fun listWorkouts(config: ServerConfig): HttpResult =
        request(config, "GET", "/api/v1/workouts?limit=$LIST_LIMIT", readBody = true)

    /** `GET /api/v1/workouts/{id}`: the body is the workout document. */
    open suspend fun getWorkout(
        config: ServerConfig,
        workoutId: String,
    ): HttpResult = request(config, "GET", "/api/v1/workouts/$workoutId", readBody = true)

    /** `POST /api/v1/health/records`. */
    open suspend fun postHealthRecords(
        config: ServerConfig,
        json: String,
    ): HttpResult =
        request(
            config,
            "POST",
            "/api/v1/health/records",
            contentType = "application/json",
            body = json.toByteArray(Charsets.UTF_8),
        )

    /** `PUT /api/v1/cardio/{session_id}`. */
    open suspend fun putCardio(
        config: ServerConfig,
        sessionId: String,
        json: String,
    ): HttpResult =
        request(
            config,
            "PUT",
            "/api/v1/cardio/$sessionId",
            contentType = "application/json",
            body = json.toByteArray(Charsets.UTF_8),
        )

    /** `POST /api/v1/events`; [event] is a name of docs/automations.md. */
    open suspend fun postEvent(
        config: ServerConfig,
        event: String,
    ): HttpResult =
        request(
            config,
            "POST",
            "/api/v1/events",
            contentType = "application/json",
            body = """{"event": "$event"}""".toByteArray(Charsets.UTF_8),
        )

    suspend fun putWorkout(
        config: ServerConfig,
        workoutId: String,
        json: String,
    ): HttpResult =
        request(
            config,
            "PUT",
            "/api/v1/workouts/$workoutId",
            contentType = "application/json",
            body = json.toByteArray(Charsets.UTF_8),
        )

    @Suppress("LongParameterList")
    private suspend fun request(
        config: ServerConfig,
        method: String,
        path: String,
        contentType: String? = null,
        headers: Map<String, String> = emptyMap(),
        body: ByteArray? = null,
        file: File? = null,
        readBody: Boolean = false,
        readError: Boolean = false,
    ): HttpResult =
        withContext(Dispatchers.IO) {
            var conn: HttpURLConnection? = null
            try {
                conn = URL(config.url.trimEnd('/') + path).openConnection() as HttpURLConnection
                conn.requestMethod = method
                conn.connectTimeout = CONNECT_TIMEOUT_MS
                conn.readTimeout = READ_TIMEOUT_MS
                // A redirect would resend the token to another address.
                conn.instanceFollowRedirects = false
                if (config.token.isNotEmpty()) conn.setRequestProperty("Authorization", "Bearer ${config.token}")
                conn.setRequestProperty("Accept", "application/json")
                contentType?.let { conn.setRequestProperty("Content-Type", it) }
                headers.forEach { (k, v) -> conn.setRequestProperty(k, v) }
                if (body != null || file != null) send(conn, body, file)
                val code = conn.responseCode
                val stream = if (code >= HTTP_ERROR_MIN) conn.errorStream else conn.inputStream
                // Drain so the connection can be reused.
                // Always read to the end so the connection can be reused (nullOutputStream() needs API 33).
                val bytes = stream?.use { it.readBytes() }
                val text = bytes?.takeIf { readBody && (readError || code < HTTP_ERROR_MIN) }?.toString(Charsets.UTF_8)
                HttpResult(code, text)
            } catch (_: IOException) {
                HttpResult(null)
            } catch (_: IllegalArgumentException) {
                // An address that parses but cannot be opened, such as a port out of range.
                HttpResult(null)
            } finally {
                conn?.disconnect()
            }
        }

    private fun send(
        conn: HttpURLConnection,
        body: ByteArray?,
        file: File?,
    ) {
        conn.doOutput = true
        conn.setFixedLengthStreamingMode(file?.length() ?: body!!.size.toLong())
        conn.outputStream.use { out ->
            if (file != null) file.inputStream().use { it.copyTo(out, BUFFER) } else out.write(body!!)
        }
    }

    companion object {
        private const val CONNECT_TIMEOUT_MS = 10_000
        private const val READ_TIMEOUT_MS = 60_000
        private const val HTTP_ERROR_MIN = 400
        private const val LIST_LIMIT = 500
        private const val BUFFER = 64 * 1024

        fun sha256(file: File): String {
            val digest = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { input ->
                val buffer = ByteArray(BUFFER)
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    digest.update(buffer, 0, n)
                }
            }
            return digest.digest().joinToString("") { "%02x".format(it) }
        }
    }
}
