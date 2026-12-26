// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sync

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** How `POST /api/v1/pairings/claim` ended. */
sealed interface ClaimResult {
    data class Connected(
        val token: String,
        val userName: String,
    ) : ClaimResult {
        // The default data-class text would print the token.
        override fun toString(): String = "Connected(token=***)"
    }

    /** Unknown, used or expired. */
    data object WrongCode : ClaimResult

    data object TooManyAttempts : ClaimResult

    /** The address answers, but has no pairing codes. */
    data object ServerTooOld : ClaimResult

    data object Unreachable : ClaimResult

    data class Unexpected(
        val httpCode: Int,
    ) : ClaimResult
}

/** Body and answer of the claim call (docs/api.md, "Access"). */
object PairingClaim {
    const val PATH = "/api/v1/pairings/claim"

    private const val LABEL_MAX = 60
    private const val HTTP_OK_MIN = 200
    private const val HTTP_OK_MAX = 299
    private const val HTTP_NOT_FOUND = 404
    private const val HTTP_METHOD_NOT_ALLOWED = 405
    private const val HTTP_TOO_MANY = 429

    /** The device name sent with the code: 1 to 60 characters. */
    fun label(model: String): String =
        model
            .trim()
            .take(LABEL_MAX)
            .trim()
            .ifEmpty { "Android" }

    fun requestBody(
        code: String,
        label: String,
    ): String =
        buildJsonObject {
            put("code", code)
            put("label", label)
        }.toString()

    /** [httpCode] is null when the server could not be reached. */
    fun read(
        httpCode: Int?,
        body: String?,
    ): ClaimResult {
        if (httpCode == null) return ClaimResult.Unreachable
        val json = body?.let { runCatching { Json.parseToJsonElement(it) }.getOrNull() } as? JsonObject
        return when {
            httpCode in HTTP_OK_MIN..HTTP_OK_MAX -> connected(json) ?: ClaimResult.Unexpected(httpCode)
            httpCode == HTTP_NOT_FOUND && json?.text("error") == "wrong_code" -> ClaimResult.WrongCode
            httpCode == HTTP_NOT_FOUND || httpCode == HTTP_METHOD_NOT_ALLOWED -> ClaimResult.ServerTooOld
            httpCode == HTTP_TOO_MANY -> ClaimResult.TooManyAttempts
            else -> ClaimResult.Unexpected(httpCode)
        }
    }

    private fun connected(json: JsonObject?): ClaimResult.Connected? {
        val token = json?.text("token")
        val name = (json?.get("user") as? JsonObject)?.text("name")
        return if (token.isNullOrBlank() || name.isNullOrBlank()) null else ClaimResult.Connected(token, name)
    }

    private fun JsonObject.text(key: String): String? = (get(key) as? JsonPrimitive)?.takeIf { it.isString }?.content
}
