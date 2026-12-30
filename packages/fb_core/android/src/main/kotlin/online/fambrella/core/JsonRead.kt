package online.fambrella.core

import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.longOrNull

/*
 * Reading JSON without ever throwing. What comes from the network may be newer than this app or simply wrong: one
 * bad field must cost that field and not the whole alert.
 */

/** The JSON settings of all plugins. */
val FbJson: Json = Json {
    ignoreUnknownKeys = true
    coerceInputValues = true
    encodeDefaults = true
}

/** Reads a JSON object from text, or null when it is not one. */
fun parseJsonObject(text: String): JsonObject? =
    runCatching { FbJson.parseToJsonElement(text) as? JsonObject }.getOrNull()

private fun JsonObject.primitive(key: String): JsonPrimitive? =
    (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }

/** A text, or null. Numbers and booleans are read as text too. */
fun JsonObject.text(key: String): String? = primitive(key)?.content

/** A whole number, or null. `45.0` counts as 45. */
fun JsonObject.int(key: String): Int? = long(key)?.takeIf { it in Int.MIN_VALUE..Int.MAX_VALUE }?.toInt()

/** A whole number, or null. */
fun JsonObject.long(key: String): Long? =
    primitive(key)?.let { it.longOrNull ?: it.doubleOrNull?.takeIf(Double::isFinite)?.toLong() }

/** A number, or null. */
fun JsonObject.double(key: String): Double? = primitive(key)?.doubleOrNull?.takeIf(Double::isFinite)

/** A boolean, or null. */
fun JsonObject.bool(key: String): Boolean? = primitive(key)?.booleanOrNull

/** A point in time, or null. */
fun JsonObject.time(key: String): Instant? = text(key)?.let(::parseTime)

/** An object, or null. */
fun JsonObject.obj(key: String): JsonObject? = this[key] as? JsonObject

/** The objects of a list; anything else in it is skipped. */
fun JsonObject.objects(key: String): List<JsonObject> =
    (this[key] as? JsonArray)?.filterIsInstance<JsonObject>().orEmpty()

/** The texts of a list; anything else in it is skipped. */
fun JsonObject.texts(key: String): List<String> =
    (this[key] as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.takeIf { p -> p !is JsonNull }?.content }.orEmpty()

/** Reads an ISO 8601 time with `Z` or an offset, or null. */
fun parseTime(text: String): Instant? = runCatching { OffsetDateTime.parse(text).toInstant() }.getOrNull()

private val isoMillis: DateTimeFormatter =
    DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)

/** The time as the server wants it: `2026-12-30T09:00:00.000Z`. */
fun Instant.toIso(): String = isoMillis.format(truncatedTo(ChronoUnit.MILLIS))

/** The time as a JSON value, or JSON null. */
fun Instant?.toJson(): JsonElement = if (this == null) JsonNull else JsonPrimitive(toIso())
