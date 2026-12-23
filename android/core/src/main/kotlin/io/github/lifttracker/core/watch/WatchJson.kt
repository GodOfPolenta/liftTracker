// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull

// Typed reads of the watch messages: a wrong type throws [IllegalArgumentException].

internal fun JsonElement.obj(): JsonObject = requireNotNull(this as? JsonObject) { "object" }

internal fun JsonElement.array(): JsonArray = requireNotNull(this as? JsonArray) { "array" }

internal fun JsonObject.value(key: String): JsonElement? = this[key]?.takeIf { it !is JsonNull }

internal fun JsonObject.array(key: String): JsonArray = requireNotNull(value(key)) { key }.array()

/** Null when absent; throws [IllegalArgumentException] when it is not a string. */
internal fun JsonObject.text(key: String): String? =
    value(key)?.let {
        val primitive = it as? JsonPrimitive
        require(primitive != null && primitive.isString) { key }
        primitive.content
    }

internal fun JsonObject.number(key: String): Double? =
    value(key)?.let { requireNotNull((it as? JsonPrimitive)?.doubleOrNull?.takeIf(Double::isFinite)) { key } }

internal fun JsonObject.flag(key: String): Boolean? =
    value(key)?.let { requireNotNull((it as? JsonPrimitive)?.booleanOrNull) { key } }

/** Whole numbers are written without a decimal part, as the web app does. */
internal fun plainNumber(value: Double): JsonPrimitive =
    if (value == Math.rint(value)) JsonPrimitive(value.toLong()) else JsonPrimitive(value)
