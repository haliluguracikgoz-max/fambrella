package online.fambrella.alert.board

import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.alert.AlertTypes
import online.fambrella.alert.Moment
import online.fambrella.core.Envelope
import online.fambrella.core.Priority
import online.fambrella.core.bool
import online.fambrella.core.int
import online.fambrella.core.long
import online.fambrella.core.obj
import online.fambrella.core.text

/** Something that needs this person now: it rings and fills the screen. */
internal data class Alert(
    /** What it is about, for example `siren:<sirenId>`. A repeated siren is the same alert. */
    val key: String,
    val kind: Kind,
    /** The tag of its notification. */
    val tag: String,
    /** What the server sent, the newest one. Null for the countdown after a crash, which nobody sends. */
    val envelope: JsonObject?,
    /** When it began to ring, the last time. */
    val since: Moment,
    /** How long it rings; 0 for one that comes without a sound. */
    val ringMs: Long,
    val phase: Phase = if (ringMs > 0) Phase.Ringing else Phase.Quiet,
    /** Whether it has a card. Without one it is only a notification any more. */
    val open: Boolean = true,
    /** A crash drill, which tells nobody. */
    val drill: Boolean = false,
) {
    /**
     * In the order of urgency: first the person's own life, then somebody else's, then what is said to them.
     * [danger] decides about the colour of the panel: red for somebody in danger, yellow for somebody who asks.
     */
    enum class Kind(val rank: Int, val danger: Boolean) {
        Crash(0, true),
        Sos(1, true),

        /** Somebody's safety timer ran out. */
        Timer(1, true),

        /** Any other critical envelope, for example "I need help". */
        Help(1, true),

        /** The person's own safety timer. */
        Due(2, false),
        Siren(3, false),

        /** "How are you?", asked louder. */
        Question(4, false),
    }

    enum class Phase { Ringing, Quiet, Answered }

    /** The envelope, read. */
    val message: Envelope? by lazy(LazyThreadSafetyMode.PUBLICATION) { Envelope.parse(envelope) }
    val data: JsonObject get() = message?.data ?: JsonObject(emptyMap())
    val waits: Boolean get() = phase != Phase.Answered

    fun ringLeftMs(now: Moment): Long = if (phase == Phase.Ringing) ringMs - (now - since) else 0

    /** Takes over the new position. A place without a name takes the old name away, or "School" stays while somebody is driven off. */
    fun moved(new: JsonObject): Alert {
        val old = envelope ?: return this
        val place = JsonObject(mapOf("point" to (new["point"] ?: JsonNull), "place" to (new["place"] ?: JsonNull)))
        return copy(envelope = JsonObject(old + ("data" to JsonObject(data + place))))
    }

    /** Leaves out the content, so that it cannot end up in a log. */
    override fun toString() = "Alert($kind, $phase)"

    fun toJson(): JsonObject = buildJsonObject {
        put("key", key)
        put("kind", kind.name)
        put("tag", tag)
        put("envelope", envelope ?: JsonNull)
        put("since", since.toJson())
        put("ringMs", ringMs)
        put("phase", phase.name)
        put("open", open)
        put("drill", drill)
    }

    companion object {
        private const val RING_MS = 60_000L

        fun parse(json: JsonObject): Alert? {
            return Alert(
                key = json.text("key") ?: return null,
                kind = Kind.entries.firstOrNull { it.name == json.text("kind") } ?: return null,
                tag = json.text("tag") ?: return null,
                envelope = json.obj("envelope"),
                since = Moment.parse(json.obj("since")) ?: return null,
                ringMs = json.long("ringMs") ?: 0,
                phase = Phase.entries.firstOrNull { it.name == json.text("phase") } ?: Phase.Quiet,
                open = json.bool("open") ?: false,
                drill = json.bool("drill") ?: false,
            )
        }

        /** The alert an envelope makes, or null when it is an ordinary notification. */
        fun of(envelope: Envelope, now: Moment): Alert? {
            val data = envelope.data
            val critical = envelope.priority == Priority.Critical
            fun alert(kind: Kind, key: String, ringMs: Long = RING_MS) = Alert(key, kind, envelope.tag, envelope.raw, now, ringMs)
            return when (envelope.type) {
                AlertTypes.SIREN_START ->
                    alert(Kind.Siren, "siren:${data.text("sirenId")}", (data.int("ringSec") ?: 60).coerceIn(5, 180) * 1000L)
                AlertTypes.SOS_START -> alert(Kind.Sos, "sos:${data.text("sosId")}", if (data.bool("quiet") == true) 0 else RING_MS)
                AlertTypes.TIMER_ALERT -> alert(Kind.Timer, "timer:${data.text("timerId")}")
                // From the server and from the phone's own alarm: one reminder, held together by the tag.
                AlertTypes.TIMER_DUE, AlertTypes.REMINDER_TIMER -> if (!critical) null else {
                    val graceMs = (data.int("graceSec") ?: 120).coerceIn(10, 600) * 1000L
                    // The others are told at a fixed time, however late this arrives. Ten seconds are for the person anyway.
                    val late = envelope.at?.let { now.wallMs - it.toEpochMilli() }?.coerceIn(0, graceMs - 10_000) ?: 0
                    alert(Kind.Due, "due:${envelope.tag}", graceMs).copy(since = now + -late)
                }
                AlertTypes.CHECKIN_ASK -> if ((data.int("level") ?: 1) >= 2) alert(Kind.Question, "question:${data.text("checkinId")}") else null
                else -> if (critical && envelope.notify != null) alert(Kind.Help, "help:${envelope.tag}") else null
            }
        }

        /** The countdown after a suspected crash. */
        fun crash(seconds: Int, drill: Boolean, now: Moment) =
            Alert(CRASH, Kind.Crash, CRASH, null, now, seconds * 1000L, drill = drill)

        const val CRASH = "crash"
    }
}
