package online.fambrella.alert

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.long

/**
 * A point in time that waiting can be measured from. The clock on the wall can be set while an SOS runs, the clock
 * since the start of the phone can not; so that one counts, and the wall only helps across a restart.
 */
internal data class Moment(val boot: Long, val elapsedMs: Long, val wallMs: Long) {
    /** Milliseconds that have passed since [earlier]. */
    operator fun minus(earlier: Moment): Long = when (boot) {
        earlier.boot -> elapsedMs - earlier.elapsedMs
        else -> (wallMs - earlier.wallMs).coerceAtLeast(0)
    }

    operator fun plus(ms: Long) = Moment(boot, elapsedMs + ms, wallMs + ms)

    fun toJson(): JsonObject = buildJsonObject {
        put("boot", boot)
        put("elapsed", elapsedMs)
        put("wall", wallMs)
    }

    companion object {
        fun parse(json: JsonObject?): Moment? {
            return Moment(json?.long("boot") ?: return null, json.long("elapsed") ?: return null, json.long("wall") ?: return null)
        }
    }
}
