package online.fambrella.core.internal.inbox

import kotlinx.serialization.json.JsonObject
import online.fambrella.core.Envelope
import online.fambrella.core.Notify
import online.fambrella.core.Priority
import online.fambrella.core.bool
import online.fambrella.core.internal.remind.ReminderPlan
import online.fambrella.core.obj
import online.fambrella.core.text

/** Where received envelopes are kept until they have been handled, and their ids for longer. */
internal interface InboxStore {
    /** Writes an envelope down, and with [first] before all others that wait. Returns false when its id was there already. */
    suspend fun remember(id: String, body: JsonObject, nowMs: Long, first: Boolean): Boolean

    /** The envelope has been handled; only its id is kept. */
    suspend fun handled(id: String)

    /** Envelopes the process died over. Those that were tried [maxTries] times already are given up. */
    suspend fun unfinished(maxTries: Int): List<JsonObject>
}

/** Decisions about received envelopes. Knows no Android. */
internal object InboxRules {
    /** What to do with an envelope that has just arrived. */
    enum class Verdict { Handle, TooLate }

    /** Whether an envelope is still worth anything. [nowMs] is the server's time. */
    fun judge(envelope: Envelope, nowMs: Long): Verdict {
        val expiresAt = envelope.expiresAt?.toEpochMilli() ?: return Verdict.Handle
        // Taking something back or fetching something new is never wrong, however late it comes.
        if (envelope.type in timeless) return Verdict.Handle
        return if (nowMs > expiresAt) Verdict.TooLate else Verdict.Handle
    }

    /**
     * What an envelope is about. Envelopes about the same thing are handled one after the other, so that "stop"
     * can never overtake "start"; everything else runs side by side.
     */
    fun subject(envelope: Envelope): String {
        for (key in subjectKeys) envelope.data.text(key)?.let { return it }
        val tag = (if (envelope.type == "cancel") envelope.data.text("tag") else null) ?: envelope.notify?.tag
        // Tags look like "siren:<id>", so they name the same subject as the id in the data.
        return tag?.substringAfterLast(':') ?: envelope.id
    }

    /**
     * True for what is over once the person has seen the page it is about. An emergency is not, nor is a reminder:
     * the phone may lie on the table with the app open while a medicine is due. And whoever tries whether
     * notifications come asks for one on the very page it leads to.
     */
    fun isNews(envelope: Envelope): Boolean =
        envelope.priority != Priority.Critical && ReminderPlan.idOf(envelope) == null && envelope.type != "safety.test"

    /**
     * True when something comes without a sound, a vibration or light, because the person in danger must not be given
     * away. Everything on their other devices comes like this, and looks as on any other day: a tablet that says less
     * than usual would be a trace.
     */
    fun isQuiet(envelope: Envelope): Boolean = envelope.data.bool("quiet") == true

    /**
     * True for a helper who is so close by that the danger may stand next to them, too. Then the notification says
     * nothing but the words the server has written for this, and the rest is only to be seen on the unlocked phone.
     */
    fun isNeutral(envelope: Envelope): Boolean = isQuiet(envelope) && envelope.data.obj("neutral") != null

    /**
     * True for a neutral alert that nobody has looked at for minutes, and nobody else is left who could help. It says no
     * more than before, but it is heard: as any message on this phone, so whoever stands there learns nothing from it.
     */
    fun soundsLikeMessage(envelope: Envelope): Boolean = isNeutral(envelope) && envelope.notify?.sound == Notify.Sound.Default

    /**
     * True for what must not leave this phone. Without our app on a watch Android sends it every notification by itself,
     * and the wrist vibrates and lights up, whatever is silent here. A bridge tag stops that only where our app is.
     */
    fun staysOnPhone(envelope: Envelope): Boolean =
        isQuiet(envelope) || envelope.priority != Priority.Critical && envelope.notify?.sound == Notify.Sound.None

    /** True when somebody waits to hear that this envelope rings, see `docs/api/device.md` "Reached". */
    fun hasToRing(envelope: Envelope): Boolean =
        envelope.priority == Priority.Critical && envelope.notify != null && !isQuiet(envelope)

    private val subjectKeys = listOf("sirenId", "sosId", "checkinId", "timerId")
    private val timeless = setOf("siren.stop", "sos.end", "live.end", "cancel", "config.changed")
}

/** Remembers the last ids, so that a repetition is recognised without looking at the disk. Safe from any thread. */
internal class RecentIds(private val size: Int = 500) {
    private val ids = object : LinkedHashMap<String, Unit>() {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Unit>?) = this.size > this@RecentIds.size
    }

    /** Returns true when the id is new. */
    @Synchronized
    fun add(id: String): Boolean = ids.put(id, Unit) == null

    @Synchronized
    fun clear() = ids.clear()
}
