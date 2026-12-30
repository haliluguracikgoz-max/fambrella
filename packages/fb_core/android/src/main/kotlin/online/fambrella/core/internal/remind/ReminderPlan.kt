package online.fambrella.core.internal.remind

import java.time.Duration
import java.time.Instant
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.Envelope
import online.fambrella.core.Reminder
import online.fambrella.core.obj
import online.fambrella.core.text
import online.fambrella.core.toIso

/** What has happened with one reminder on this phone. */
internal data class ReminderState(
    val id: String,
    /** The time it belongs to. When the server moves the reminder, everything starts over. */
    val at: Instant,
    val rung: Int = 0,
    val lastRungAt: Instant? = null,
    val snoozedUntil: Instant? = null,
    val done: Boolean = false,
)

/** Where [ReminderState]s are kept. */
internal interface ReminderStore {
    suspend fun loadStates(): List<ReminderState>
    suspend fun save(states: List<ReminderState>, gone: List<String>)
}

/** One ringing. */
internal data class Ringing(val reminder: Reminder, val count: Int)

/** Doses that were due before [since] do not ring before [until]. */
internal data class Patience(val since: Instant, val until: Instant)

/**
 * Decides which reminder rings when. Knows no Android and no clock; one owner calls it.
 *
 * A reminder rings at its time, again every `repeatEveryMin` minutes until `repeatUntil` unless it is answered, and
 * once after a snooze. Whatever was missed while the phone was off rings once as soon as it is on again, unless it has
 * expired.
 */
internal class ReminderPlan {
    private var reminders = emptyMap<String, Reminder>()
    private val states = HashMap<String, ReminderState>()
    private val changed = HashSet<String>()
    private val gone = HashSet<String>()

    /**
     * Set when the phone has been off: a dose of that time may have been answered on another phone, and whoever is asked
     * once more may take it twice. So it waits a moment for what the server knows.
     */
    var patience: Patience? = null

    /** What is planned, soonest first. */
    fun upcoming(now: Instant): List<Reminder> =
        reminders.values.filter { next(it) != null && now < end(it) }.sortedBy { next(it) }

    /** Uses the stored states. */
    fun restore(saved: List<ReminderState>) {
        for (s in saved) states.putIfAbsent(s.id, s)
    }

    /** Takes over the reminders of a new configuration. Returns the tags whose notification has to go. */
    fun replace(list: List<Reminder>): List<String> {
        val fresh = list.associateBy(Reminder::id)
        val left = reminders.values.filter { it.id !in fresh }
        for (old in left) {
            // What this phone took as answered altogether is asked for from the beginning: something is left of it.
            val heir = list.heirOf(old)?.takeIf { it.id !in reminders && !state(old).done } ?: continue
            put(state(old).copy(id = heir.id))
        }
        val obsolete = left.filter { isShowing(it) && list.heirOf(it) == null }.map(Reminder::tag)
        reminders = fresh
        for (id in states.keys.filter { it !in fresh }) {
            states.remove(id)
            changed.remove(id)
            gone += id
        }
        return obsolete
    }

    /** What lies there and says something else in [list], for example because one of two medicines was taken. */
    fun reworded(list: List<Reminder>, now: Instant): List<Ringing> {
        val fresh = list.associateBy(Reminder::id)
        return lying(now).mapNotNull { (old, count) ->
            val same = fresh[old.id]?.takeIf { it.at == old.at } ?: list.heirOf(old)
            same?.takeIf { it.title != old.title || it.body != old.body || it.expiresAt != old.expiresAt }?.let { Ringing(it, count) }
        }
    }

    /** The same under a new id: some of the doses of that time were answered, and it goes on for the others. */
    private fun List<Reminder>.heirOf(old: Reminder): Reminder? = find { it.tag == old.tag && it.at == old.at && it.id != old.id }

    /** The reminders that ring now. They count as rung from here on. */
    fun due(now: Instant): List<Ringing> = reminders.values
        .filter { r -> next(r)?.let { it <= now } == true && now < end(r) }
        .sortedBy { it.at }
        .map { r ->
            val rung = state(r).rung + 1
            put(state(r).copy(rung = rung, lastRungAt = now, snoozedUntil = null))
            Ringing(r, rung)
        }

    /** When something rings next, or null. */
    fun nextAt(now: Instant): Instant? = reminders.values.filter { now < end(it) }.mapNotNull(::next).minOrNull()

    /** Rings again at [until]. Takes the id or, of a dose, the tag. */
    fun snooze(idOrTag: String, until: Instant): Reminder? = (reminders[idOrTag] ?: reminders.values.find { it.kind == DOSE && it.tag == idOrTag })
        ?.also { put(state(it).copy(snoozedUntil = until, done = false)) }

    /** Never rings again, nor does any other with the same tag. Takes the id or the tag. Returns those that end now. */
    fun done(idOrTag: String): List<Reminder> {
        val tag = reminders[idOrTag]?.tag ?: idOrTag
        return reminders.values.filter { it.tag == tag && !state(it).done }
            .onEach { put(state(it).copy(done = true, snoozedUntil = null)) }
    }

    /** What has rung, waits for its answer and does not ring at this very moment. */
    fun lying(now: Instant): List<Ringing> = reminders.values
        .filter { r -> isShowing(r) && now < end(r) && next(r)?.let { it <= now } != true }
        .map { Ringing(it, state(it).rung) }

    /** What has to be written down since the last time: states, and ids to forget. */
    fun takeChanges(): Pair<List<ReminderState>, List<String>> {
        val result = changed.mapNotNull(states::get) to gone.toList()
        changed.clear()
        gone.clear()
        return result
    }

    /** Forgets everything, for sign-out. */
    fun clear() {
        reminders = emptyMap()
        states.clear()
        changed.clear()
        gone.clear()
    }

    private fun state(r: Reminder): ReminderState = states[r.id]?.takeIf { it.at == r.at } ?: ReminderState(r.id, r.at)

    private fun put(state: ReminderState) {
        states[state.id] = state
        changed += state.id
        gone -= state.id
    }

    private fun isShowing(r: Reminder): Boolean = state(r).let { it.rung > 0 && !it.done }

    private fun next(r: Reminder): Instant? {
        val at = nextOf(r) ?: return null
        val wait = patience?.takeIf { r.kind == DOSE && r.at < it.since } ?: return at
        return maxOf(at, wait.until)
    }

    private fun nextOf(r: Reminder): Instant? {
        val s = state(r)
        return when {
            s.done -> null
            s.snoozedUntil != null -> s.snoozedUntil
            s.rung == 0 -> r.at
            r.repeatEveryMin == null -> null
            else -> repeat(r, r.repeatEveryMin * 60_000L, s.lastRungAt ?: r.at)
                .takeIf { it < r.expiresAt && (r.repeatUntil == null || it <= r.repeatUntil) }
        }
    }

    /** The next repetition. Always counted from the planned time, so that small delays do not add up. */
    private fun repeat(r: Reminder, everyMs: Long, last: Instant): Instant {
        // Whoever was reminded late is not reminded again a moment later.
        val earliest = last.toEpochMilli() + everyMs / 2 - r.at.toEpochMilli()
        return r.at.plusMillis(Math.floorDiv(earliest + everyMs - 1, everyMs).coerceAtLeast(1) * everyMs)
    }

    /**
     * From here on it does not ring any more. Whoever asked to be reminded later is reminded, even past the end, but not
     * of a dose: by then the next one is due, and two reminders of the same medicine would be two tablets.
     */
    private fun end(r: Reminder): Instant =
        state(r).snoozedUntil?.takeIf { r.kind != DOSE }?.plus(SNOOZE_GRACE)?.let { maxOf(it, r.expiresAt) } ?: r.expiresAt

    companion object {
        private val SNOOZE_GRACE: Duration = Duration.ofHours(1)
        private const val DOSE = "dose"

        /** The envelope this phone sends to itself when a reminder is due. */
        fun envelope(ring: Ringing, now: Instant): Envelope? {
            val r = ring.reminder
            val notify = buildJsonObject {
                for (key in listOf("channel", "title", "body", "link", "sound", "face", "actions")) r.raw[key]?.let { put(key, it) }
                put("tag", r.tag)
            }
            return Envelope.parse(
                buildJsonObject {
                    put("v", 1)
                    put("id", "reminder:${r.id}:${r.at.toEpochMilli()}:${ring.count}")
                    put("type", "reminder.${r.kind}")
                    put("at", now.toIso())
                    put("expiresAt", maxOf(r.expiresAt, now.plus(SNOOZE_GRACE)).toIso())
                    put("priority", if (r.urgent) "critical" else "high")
                    put("notify", notify)
                    put("data", r.raw)
                },
            )
        }

        /** The id of the reminder an envelope came from, or null when the server sent it. */
        fun idOf(envelope: Envelope): String? = envelope.data.text("id").takeIf { envelope.type.startsWith("reminder.") }

        /**
         * A reminder that shows the notification of an envelope once more, or null when there was none. Null for a dose
         * as well: one that the plan does not know any more was answered elsewhere, or its time is over.
         */
        fun later(envelope: Envelope, at: Instant): Reminder? {
            if (envelope.type == "reminder.$DOSE") return null
            val notify = envelope.raw.obj("notify") ?: return null
            return Reminder.parse(
                buildJsonObject {
                    for ((key, value) in notify) put(key, value)
                    put("id", "later:${envelope.id}")
                    put("kind", "later")
                    put("tag", envelope.tag)
                    put("at", at.toIso())
                    put("expiresAt", at.plus(SNOOZE_GRACE).toIso())
                },
            )
        }
    }
}
