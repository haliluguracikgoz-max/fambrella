package online.fambrella.widget

import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.DeviceConfig
import online.fambrella.core.FbCoreApi
import online.fambrella.core.Summary
import online.fambrella.core.bool
import online.fambrella.core.int
import online.fambrella.core.obj
import online.fambrella.core.objects
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import online.fambrella.core.time
import online.fambrella.core.toJson

/**
 * Keeps a silent SOS out of the widgets. Whoever glances at them sees what would stand there without it, from the
 * second it begins until [REST] after its end, also after a restart in the middle of it.
 *
 * One's own SOS interrupts a stopped protection, but the widgets go on saying that it is stopped. And questions and
 * alarms that come meanwhile wait, like everything else on this phone.
 *
 * Of somebody else whoever may know of it suddenly learns more than that person shares: where they are, since when,
 * how full their battery is. The widgets show them as they were before.
 */
internal class Discretion(private val core: FbCoreApi) {
    /** What the widgets may show. */
    class Sight internal constructor(val paused: Boolean, val summary: Summary?, val canCall: Boolean, private val own: Own?) {
        /** Whether something that began at [at] has to wait. */
        fun hides(at: Instant?): Boolean = own.hides(at)
    }

    /** The own silent SOS. [until] is set once it is over. */
    internal data class Own(val from: Instant, val until: Instant?)

    /** Somebody with a silent SOS: how they looked before it, since when that is shown, and until when. */
    private data class Kept(val member: JsonObject, val from: Instant, val until: Instant?)

    private data class State(val stopped: Boolean = false, val own: Own? = null, val others: Map<String, Kept> = emptyMap())

    private val turn = Mutex()
    private var state: State? = null

    /** Everybody else as they were last seen on an ordinary day. */
    private var ordinary: Map<String, JsonObject> = emptyMap()

    /** Has to be asked each time the widgets may be drawn, because it remembers what stood there. */
    suspend fun look(clock: Clockwork): Sight = turn.withLock {
        val before = state ?: read()
        // Read in this order: an SOS sets `quiet` first and ends the pause last.
        val paused = core.paused.value
        val alert = core.ports.alert
        val quiet = alert?.quiet?.value == true
        val sos = alert?.sos?.value
        val own = when {
            quiet -> Own(sos?.startedAt ?: before.own?.from ?: clock.now, null)
            // One that has become loud is for everybody to see.
            before.own == null || sos != null -> null
            else -> before.own.copy(until = before.own.until ?: clock.now.plus(REST)).takeUnless { clock.past(it.until!!) }
        }
        val config = core.config.value
        val family = config?.summary?.raw
        val question = family?.obj("question")?.takeUnless { own.hides(it.time("askedAt")) }
        val alarms = family?.objects("sos").orEmpty().filterNot { own.hides(it.time("startedAt")) }
        val (members, others) = members(family?.objects("members").orEmpty(), alarms, before.others, clock)

        val now = State(if (own == null && sos == null) paused else before.stopped, own, others)
        if (now != before) write(now)
        state = now
        Sight(
            paused = if (own == null) paused else now.stopped,
            summary = family?.with("members" to JsonArray(members), "question" to (question ?: JsonNull), "sos" to JsonArray(alarms))?.let(::summary),
            // Where emergencies are closed to whoever is off, the end of the SOS would change the red button in the same minute.
            canCall = config?.alarms != false || own != null,
            own = own,
        )
    }

    /** Whoever signs in next begins anew. */
    suspend fun forget() = turn.withLock {
        state = State()
        ordinary = emptyMap()
        core.storage.delete(FILE)
    }

    private fun members(all: List<JsonObject>, alarms: List<JsonObject>, before: Map<String, Kept>, clock: Clockwork): Pair<List<JsonObject>, Map<String, Kept>> {
        val loud = alarms.filter { it.text("kind") != SILENT }.map { it.text("memberId") }
        val silent = alarms.filter { it.text("kind") == SILENT }.map { it.text("memberId") }
        val kept = mutableMapOf<String, Kept>()
        val shown = all.map { member ->
            val id = member.text("memberId") ?: return@map member
            val last = before[id]
            val next = when {
                id in loud -> null
                member.text("state") == SOS || id in silent -> last?.copy(until = null) ?: Kept(ordinary[id] ?: plain(member), clock.now, null)
                else -> last?.copy(until = last.until ?: clock.now.plus(REST))?.takeUnless { clock.past(it.until!!) }
            } ?: return@map member
            kept[id] = next
            asBefore(next, member, clock)
        }
        ordinary = all.mapNotNull { member -> member.text("memberId")?.takeUnless { it in kept || it in loud }?.let { it to member } }.toMap()
        return shown to kept
    }

    /**
     * Whose phone was heard before goes on being heard, or they would grow old as nobody does on an ordinary day. But
     * that does not begin in the same second, and where they go is not said.
     */
    private fun asBefore(kept: Kept, now: JsonObject, clock: Clockwork): JsonObject {
        val then = kept.member
        if (then.text("state") !in HEARD || !clock.past(kept.from.plus(REST))) return then
        val heard = then.with("lastSeenAt" to (now["lastSeenAt"] ?: JsonNull))
        return if (then.text("placeName") == now.text("placeName")) heard else heard.with("placeName" to JsonNull, "since" to JsonNull)
    }

    /** Somebody of whom nothing is known from before: an ordinary day without a time that could be the one of the SOS. */
    private fun plain(member: JsonObject): JsonObject {
        val battery = member.obj("battery")
        val isLow = battery?.bool("charging") != true && (battery?.int("pct") ?: 100) <= LOW_PCT
        return member.with("state" to JsonPrimitive(if (isLow) "low_battery" else "ok"), "since" to JsonNull)
    }

    private suspend fun read(): State {
        val file = core.storage.read(FILE)?.decodeToString()?.let(::parseJsonObject) ?: return State()
        return State(
            stopped = file.bool("stopped") ?: false,
            own = file.obj("own")?.let { Own(it.time("from") ?: return@let null, it.time("until")) },
            others = file.objects("others").mapNotNull { one ->
                val member = one.obj("member") ?: return@mapNotNull null
                Kept(member, one.time("from") ?: return@mapNotNull null, one.time("until")).let { kept -> member.text("memberId")?.let { it to kept } }
            }.toMap(),
        )
    }

    private suspend fun write(state: State) {
        val file = buildJsonObject {
            put("stopped", state.stopped)
            state.own?.let { put("own", span(it.from, it.until)) }
            put("others", JsonArray(state.others.values.map { span(it.from, it.until).with("member" to it.member) }))
        }
        core.storage.keep(FILE, file)
    }

    private fun span(from: Instant, until: Instant?) = JsonObject(mapOf("from" to from.toJson(), "until" to until.toJson()))

    /** The core reads a summary only as a part of a configuration. */
    private fun summary(raw: JsonObject): Summary? = DeviceConfig.parse(JsonObject(mapOf("version" to JsonPrimitive(0), "summary" to raw)))?.summary

    private fun JsonObject.with(vararg changes: Pair<String, JsonElement>) = JsonObject(this + changes)

    private companion object {
        fun Own?.hides(at: Instant?): Boolean = this != null && (at == null || at >= from)

        const val FILE = "widget-discretion"
        const val SILENT = "silent"
        const val SOS = "sos"

        /** From here on a battery counts as low, unless somebody has chosen another limit. */
        const val LOW_PCT = 15

        /** States in which a phone is heard again and again. */
        val HEARD = setOf("ok", "low_battery")

        /** So long nothing changes after a silent SOS has begun, and after it has ended. */
        val REST: Duration = Duration.ofMinutes(3)
    }
}
