package online.fambrella.core

import android.util.Log
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Keeps a silent SOS out of everything that others can see at a glance: the widgets and the watch. They show what would
 * stand there without it, from the second it begins until some minutes after its end, also after a restart in between.
 *
 * One's own interrupts a stopped protection, but it goes on looking stopped, see [FbCoreApi.looksPaused], and what is
 * known of the family stays as old as it was. So it does from the moment when the person stops it meanwhile. A question
 * that comes meanwhile waits, because perhaps somebody asks who has heard of the SOS.
 *
 * Whoever may know of somebody else's suddenly learns more about them than they share on other days: where they are,
 * since when, how full their battery is. Here they look as they did before.
 *
 * Only this is held back. An alarm that is not silent shows at once, whoever it belongs to. What is not remembered, or
 * from too long ago, is not made up: then there is what the server says, only without the word SOS.
 *
 * Nothing changes at a moment of its own. After those minutes a picture changes when it is drawn for another reason.
 */
class Discretion private constructor(private val core: FbCoreApi) {
    class Sight internal constructor(
        /** The same as [FbCoreApi.looksPaused]. */
        val paused: Boolean,
        /** In the place of [DeviceConfig.summary]. A silent SOS is still in its `sos`; whoever is in there gets no call. */
        val summary: Summary?,
        /** In the place of [DeviceConfig.alarms]: whether an SOS from here would reach anybody. */
        val canCall: Boolean,
        /** In the place of [LinkState.heardAt]. */
        val heardAt: Instant?,
        /** Since when an own silent SOS is kept out. Null when there is none. */
        val since: Instant?,
    )

    /** When a silent SOS began, and until when it is kept out. That is open for as long as it runs. */
    private data class Time(val from: Instant, val until: Instant? = null) {
        /** Null when it is over for long enough, and also when no SOS can be meant, because none runs for so long. */
        fun at(now: Instant): Time? = takeUnless { until != null && now >= until || now >= from.plus(LONGEST).plus(REST) || now < from.minus(REST) }

        fun ends(now: Instant): Time = copy(until = until ?: now.plus(REST))
    }

    /** One's own, and on a stopped phone what was known of the family before it. */
    private data class Own(val time: Time, val still: Still?)

    private data class Still(val family: JsonObject?, val heardAt: Instant?)

    /** Somebody else with one, as they looked before it. */
    private data class Kept(val member: JsonObject, val time: Time)

    private data class State(val own: Own? = null, val others: Map<String, Kept> = emptyMap())

    private val turn = Mutex()
    private var state: State? = null

    /** Everybody else as they were last seen on an ordinary day. */
    private var ordinary: Map<String, JsonObject> = emptyMap()

    /** What a stopped phone knew the last time. */
    private var still: Still? = null

    init {
        core.onClear { turn.withLock { forget() } }
    }

    /** What may be shown at the moment [now]. To be asked for every picture, because this remembers what was in it. */
    suspend fun look(now: Instant = core.now()): Sight = turn.withLock {
        val paused = core.looksPaused.value
        val quiet = core.ports.alert?.quiet?.value == true
        val sos = core.ports.alert?.sos?.value
        val runs = quiet || sos?.kind == SosKind.Silent
        val config = core.config.value
        val heardAt = core.link.value.heardAt
        // Whoever has signed out, perhaps during their own SOS, leaves nothing here.
        if (!core.isSignedIn) {
            if (state != State()) forget()
            return Sight(paused, config?.summary, config?.alarms != false, heardAt, null)
        }
        val before = state ?: read()
        val own = when {
            // An SOS sets `quiet` first, and the rest a moment later.
            runs -> Own(Time(sos?.startedAt ?: before.own?.time?.from ?: now), if (before.own == null) still else before.own.still)
            // One that has become loud is for everybody to see.
            sos != null -> null
            else -> before.own?.run { copy(time = time.ends(now)) }
        }?.takeIf { it.time.at(now) != null }
        val family = config?.summary?.raw
        val (members, others) = members(family, before.others, now)
        val seen = when {
            family == null || own == null && members == family.objects("members") -> family
            else -> family.with("members" to JsonArray(members), "question" to (family.obj("question")?.takeUnless { own?.time.hides(it) } ?: JsonNull))
        }
        val asSeen = if (paused) own?.still ?: Still(seen?.withoutEmpty(), heardAt) else null
        if (own == null) still = asSeen
        val asStopped = asSeen.takeIf { own != null }
        val next = State(own?.copy(still = asSeen), others)
        if (next != before) write(next)
        state = next
        Sight(
            paused = paused,
            summary = when {
                asStopped != null -> asStopped.family?.withAlarms(family)?.let(::Summary)
                seen === family -> config?.summary
                else -> seen?.let(::Summary)
            },
            // Where nobody hears of an SOS any more, the red button would change in the very minute in which it ends.
            canCall = config?.alarms != false || own != null,
            heardAt = if (asStopped == null) heardAt else asStopped.heardAt,
            since = own?.time?.from,
        )
    }

    private fun Time?.hides(question: JsonObject): Boolean = this != null && question.time("askedAt").let { it == null || it >= from }

    /** Whoever calls for help meanwhile, and not silently, is in it with everything there is to know. */
    private fun JsonObject.withAlarms(today: JsonObject?): JsonObject {
        val known = objects("sos").mapNotNull { it.text("sosId") }.toSet()
        val new = today?.objects("sos").orEmpty().filter { it.text("kind") != SILENT && it.text("sosId") !in known }.ifEmpty { return this }
        val called = new.ids()
        val members = objects("members").map { then -> then.text("memberId").let { id -> today?.objects("members")?.find { it.text("memberId") == id }?.takeIf { id in called } } ?: then }
        return with("members" to JsonArray(members), "sos" to JsonArray(objects("sos") + new))
    }

    /** Everybody as they may be shown, and those of them who look as they did before. */
    private fun members(family: JsonObject?, before: Map<String, Kept>, now: Instant): Pair<List<JsonObject>, Map<String, Kept>> {
        val (silent, loud) = family?.objects("sos").orEmpty().partition { it.text("kind") == SILENT }.let { (a, b) -> a.ids() to b.ids() }
        val all = family?.objects("members").orEmpty()
        val kept = mutableMapOf<String, Kept>()
        val today = mutableMapOf<String, JsonObject>()
        val shown = all.map { member ->
            val id = member.text("memberId") ?: return@map member
            val runs = id !in loud && (id in silent || member.text("state") == SOS)
            val last = before[id]
            val next = when {
                id in loud -> null
                runs -> last?.run { copy(time = time.copy(until = null)) } ?: ordinary[id]?.let { Kept(it, Time(now)) }
                else -> last?.run { copy(time = time.ends(now)) }
            }?.takeIf { it.time.at(now) != null }
            when {
                next != null -> asBefore(next, member, now).also { kept[id] = next }
                runs -> member.with("state" to JsonPrimitive(if (isLow(member.obj("battery"))) LOW else OK), "since" to JsonNull)
                else -> member.also { if (id !in loud) today[id] = it }
            }
        }
        ordinary = today
        return shown to kept
    }

    private fun List<JsonObject>.ids(): Set<String> = mapNotNull { it.text("memberId") }.toSet()

    /**
     * No time stands still: each goes on from where it was. Whose phone was heard before is still heard, only not from
     * the very second on, or they would grow old as nobody does on an ordinary day. The place is gone once they have
     * left it, and where they go is not said.
     */
    private fun asBefore(kept: Kept, now: JsonObject, at: Instant): JsonObject {
        val then = kept.member
        if (then.text("state") !in HEARD || at < kept.time.from.plus(REST)) return then
        val charge = then.obj("battery")
        val battery = now.obj("battery")
        val heard = then.with("lastSeenAt" to (now["lastSeenAt"] ?: JsonNull)).let {
            if (charge == null || battery == null) return@let it
            // Their own limit may be a higher one.
            val low = isLow(battery) || then.text("state") == LOW && isLow(battery, charge.int("pct") ?: 0)
            it.with("battery" to battery, "state" to JsonPrimitive(if (low) LOW else OK))
        }
        return if (then.text("placeName") == now.text("placeName")) heard else heard.with("placeName" to JsonNull, "since" to JsonNull)
    }

    private fun isLow(battery: JsonObject?, limit: Int = LOW_PCT) = battery != null && battery.bool("charging") != true && (battery.int("pct") ?: 100) <= limit

    private suspend fun forget() {
        state = State()
        ordinary = emptyMap()
        still = null
        core.storage.delete(FILE)
    }

    // The names in the file, and the one of the file, say nothing about what it is good for.

    private suspend fun read(): State {
        val file = quietly { core.storage.read(FILE) }?.decodeToString()?.let(::parseJsonObject) ?: return State()
        fun JsonObject.span() = time("b")?.let { Time(it, time("c")) }
        return State(
            own = file.obj("d")?.let { one ->
                val family = one.obj("a")
                val heardAt = one.time("f")
                one.span()?.let { Own(it, if (family == null && heardAt == null) null else Still(family, heardAt)) }
            },
            others = file.objects("e").mapNotNull { one ->
                val member = one.obj("a") ?: return@mapNotNull null
                Kept(member, one.span() ?: return@mapNotNull null).let { kept -> member.text("memberId")?.let { it to kept } }
            }.toMap(),
        )
    }

    private suspend fun write(state: State) {
        fun span(time: Time) = JsonObject(mapOf("b" to time.from.toJson(), "c" to time.until.toJson()))
        val file = buildJsonObject {
            state.own?.let { put("d", span(it.time).with("a" to (it.still?.family ?: JsonNull), "f" to it.still?.heardAt.toJson())) }
            put("e", JsonArray(state.others.values.map { span(it.time).with("a" to it.member) }))
        }
        quietly { core.storage.write(FILE, file.toString().encodeToByteArray()) }
    }

    /** It only matters after a restart, so no picture may fail over it. */
    private suspend fun <T> quietly(block: suspend () -> T): T? = try {
        block()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        Log.w("fb_core", "$FILE: ${e.javaClass.simpleName}")
        null
    }

    private fun JsonObject.withoutEmpty() = JsonObject(filterValues { it != JsonNull && it != JsonArray(emptyList()) })

    private fun JsonObject.with(vararg changes: Pair<String, JsonElement>) = JsonObject(this + changes)

    companion object {
        private var last: Discretion? = null

        /** The one for [core]. Widgets and watch share it, or one would forget what the other knows. */
        @Synchronized
        fun of(core: FbCoreApi): Discretion = last?.takeIf { it.core === core } ?: Discretion(core).also { last = it }

        private const val FILE = "glance"
        private const val SILENT = "silent"
        private const val SOS = "sos"
        private const val OK = "ok"
        private const val LOW = "low_battery"

        /** From here on a battery counts as low, unless somebody has chosen another limit. */
        private const val LOW_PCT = 15

        /** States in which a phone is heard again and again. */
        private val HEARD = setOf(OK, LOW)

        /** For so long nothing changes after a silent SOS has begun, and after it has ended. */
        private val REST: Duration = Duration.ofMinutes(3)

        /** The server ends one that nobody ends. */
        private val LONGEST: Duration = Duration.ofHours(12)
    }
}
