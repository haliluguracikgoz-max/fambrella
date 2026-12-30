package online.fambrella.wear

import java.time.Duration
import java.time.Instant
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import online.fambrella.core.FbCoreApi
import online.fambrella.core.parseJsonObject
import online.fambrella.core.parseTime
import online.fambrella.core.toIso

/**
 * The watch takes its time from this phone, and everything here is dated by the server. On a phone with a wrong clock
 * a siren would look expired on the wrist and fresh news hours old. So whatever goes to the watch is moved to the clock
 * of the phone, and what comes from there is moved back. [phone] is that clock.
 */
internal class WatchClock(private val core: FbCoreApi, private val phone: () -> Instant = Instant::now) {
    /** How far the phone is ahead, in whole minutes: a few seconds are no matter, and nothing changes back and forth. */
    fun ahead(): Duration = Duration.ofMinutes(Math.round(Duration.between(core.now(), phone()).toMillis() / 60_000.0))

    /** A message for the watch. With a clock that is right it stays as it is, byte for byte. */
    fun toWatch(message: ByteArray, ahead: Duration = ahead()): ByteArray {
        if (ahead.isZero) return message
        return (parseJsonObject(message.decodeToString()) ?: return message).moved(ahead).toString().encodeToByteArray()
    }

    /** A time from the watch. */
    fun fromWatch(at: Instant): Instant = at.minus(ahead())

    private fun JsonElement.moved(by: Duration): JsonElement = when (this) {
        is JsonObject -> JsonObject(mapValues { (name, value) -> if (name == MARK) value else value.moved(by) })
        is JsonArray -> JsonArray(map { it.moved(by) })
        is JsonNull -> this
        is JsonPrimitive -> contentOrNull?.takeIf { isString }?.let(::parseTime)?.let { JsonPrimitive(it.plus(by).toIso()) } ?: this
    }

    private companion object {
        /** By this the watch only knows two calls for help apart, so it must be the same every time the server rings. */
        const val MARK = "alertedAt"
    }
}
