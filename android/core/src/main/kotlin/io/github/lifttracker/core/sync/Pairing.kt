// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sync

import java.net.URI
import java.net.URLDecoder

/** The pairing code of docs/api.md, "Access": 8 Crockford base32 characters. */
object PairingCode {
    private const val LENGTH = 8
    private const val GROUP = 4
    private const val ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

    /** Drops spaces and dashes, any case, O is 0, I and L are 1; null when it is not a code. */
    fun normalize(raw: String): String? {
        val code =
            raw
                .filterNot { it.isWhitespace() || it == '-' }
                .uppercase()
                .replace('O', '0')
                .replace('I', '1')
                .replace('L', '1')
        return code.takeIf { it.length == LENGTH && it.all { c -> c in ALPHABET } }
    }

    /** `ABCD-EFGH`, from a normalised code. */
    fun display(code: String): String = code.chunked(GROUP).joinToString("-")
}

/** What a `lifttracker://pair` link asks for. */
data class PairingLink(
    val server: String,
    val code: String,
) {
    // The default data-class text would print the code.
    override fun toString(): String = "PairingLink(server=$server, code=***)"

    companion object {
        private const val MAX_LENGTH = 2048

        /** `lifttracker://pair?server=<percent-encoded address>&code=<code>`; null for anything malformed. */
        fun parse(text: String): PairingLink? {
            val uri = text.takeIf { it.length <= MAX_LENGTH }?.let { runCatching { URI(it) }.getOrNull() }
            val isPair =
                uri != null &&
                    uri.scheme.equals("lifttracker", ignoreCase = true) &&
                    uri.rawAuthority.equals("pair", ignoreCase = true) &&
                    uri.rawPath.orEmpty() in setOf("", "/") &&
                    uri.rawFragment == null
            val query = if (isPair) parameters(uri.rawQuery.orEmpty()) else null
            val server = query?.get("server")?.let(::serverOf)
            val code = query?.get("code")?.let(PairingCode::normalize)
            return if (server != null && code != null) PairingLink(server, code) else null
        }

        /** The decoded parameters; null when one is repeated or badly encoded. */
        private fun parameters(rawQuery: String): Map<String, String>? {
            val pairs =
                rawQuery.split('&').map { part ->
                    // A plus sign is a plus sign in an address, not a space.
                    val value = part.substringAfter('=', "").replace("+", "%2B")
                    val decoded = runCatching { URLDecoder.decode(value, "UTF-8") }.getOrNull() ?: return null
                    part.substringBefore('=') to decoded
                }
            return pairs.toMap().takeIf { it.size == pairs.size }
        }

        /** A name before `@` could make another host look like the user's own, so it is refused. */
        private fun serverOf(address: String): String? =
            ServerUrl.normalize(address)?.takeIf { runCatching { URI(it).rawUserInfo }.getOrNull() == null }
    }
}

/** What the code field of the server settings holds. */
sealed interface Credential {
    data class Token(
        val token: String,
    ) : Credential {
        override fun toString(): String = "Token(***)"
    }

    data class Code(
        val code: String,
    ) : Credential {
        override fun toString(): String = "Code(***)"
    }

    companion object {
        private const val TOKEN_PREFIX = "lt_"

        fun isToken(text: String): Boolean = text.startsWith(TOKEN_PREFIX)

        fun read(text: String): Credential? {
            val trimmed = text.trim()
            if (isToken(trimmed)) return Token(trimmed)
            return PairingCode.normalize(trimmed)?.let(::Code)
        }
    }
}
