package online.fambrella.alert.board

import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import online.fambrella.alert.Moment
import online.fambrella.alert.board.Alert.Answer
import online.fambrella.alert.board.Alert.Kind
import online.fambrella.alert.board.Alert.Phase
import online.fambrella.alert.board.Alert.Reply
import online.fambrella.core.int
import online.fambrella.core.obj
import online.fambrella.core.objects
import online.fambrella.core.text

/**
 * All alerts on this phone at one moment, and which of them has the screen and the speaker. Only one at a time has
 * either: two sirens at once are noise, and two cards at once are none.
 */
internal data class AlertBoard(
    val alerts: List<Alert> = emptyList(),
    private val topKey: String? = null,
    /** What is over for everybody, and since when. The end can arrive before the alert it takes back. */
    private val ended: Map<String, Moment> = emptyMap(),
) {
    /** The one that is heard: the most urgent one that still rings. */
    val sounding: Alert? = alerts.filter { it.phase == Phase.Ringing }.minByOrNull { it.kind.rank }

    /** The one with the card. */
    val top: Alert? = alerts.firstOrNull { it.key == topKey }

    /** What waits behind the card, most urgent first. */
    val behind: List<Alert> = alerts.filter { it.open && it.waits && it.key != topKey }.sortedBy { it.kind.rank }

    operator fun get(key: String?): Alert? = alerts.firstOrNull { it.key == key }

    /**
     * Something new, or the next round of something known. A new call of somebody takes the place of their old one.
     * [hushed]: a silent SOS runs on this phone, so it is only kept for later.
     */
    fun arrived(new: Alert, hushed: Boolean = false): AlertBoard {
        val old = this[new.key]
        val alert = if (hushed) new.copy(phase = Phase.Quiet, open = false, heldBack = true) else new
        return when {
            new.key in ended -> this
            old == null -> with(alerts - replacedBy(new).toSet() + alert)
            !ringsAgain(old, new) -> with(replace(old.copy(envelope = new.envelope)))
            else -> with(replace(alert))
        }
    }

    /** What was there before a restart, joined with what has arrived since. */
    fun joined(before: AlertBoard, hushed: Boolean): AlertBoard = before.alerts
        .filter { this[it.key] == null && !(hushed && it.kind == Kind.Crash) }
        .fold(copy(ended = before.ended + ended)) { board, alert -> board.arrived(alert, hushed) }

    /** Calls of the same person from before [new]. Whoever answers the last one has answered them all. */
    fun replacedBy(new: Alert): List<Alert> {
        val from = new.message?.memberId.takeIf { new.kind == Kind.Siren && new.key !in ended } ?: return emptyList()
        return alerts.filter { it.kind == Kind.Siren && it.key != new.key && it.message?.memberId == from }
    }

    /** Whoever is in danger is somewhere else now. Nobody has to look up for that. */
    fun moved(key: String, data: JsonObject): AlertBoard = change(key) { it.moved(data) }

    /** The person has pressed the answer [id]. The card stays until it has said what became of it. */
    fun answered(key: String, id: String, now: Moment): AlertBoard =
        change(key) { it.copy(phase = Phase.Answered, open = true, answer = Answer(id, Reply.Sending, now), noticed = true) }

    /** What became of the answer. */
    fun replied(key: String, reply: Reply, now: Moment): AlertBoard =
        change(key) { it.copy(answer = it.answer?.copy(reply = reply, since = now)) }

    /** Answered on another device, or taken back. */
    fun settled(key: String): AlertBoard = change(key) { it.copy(phase = Phase.Answered, open = false) }

    /** The person has turned the sound off, but not answered. Not the countdown: without its end nobody would call for help. */
    fun silenced(key: String): AlertBoard =
        change(key) { if (it.phase == Phase.Ringing && it.kind != Kind.Crash) it.copy(phase = Phase.Quiet) else it }

    /** The person has put the card away. The notification stays. */
    fun closed(key: String): AlertBoard = silenced(key).change(key) { if (it.kind == Kind.Crash) it else it.copy(open = false) }

    /** Whoever is in danger is told that this person has seen it. */
    fun noticed(key: String): AlertBoard = change(key) { it.copy(noticed = true) }

    /** What may be seen above the lock screen, by anybody. */
    fun inPublic(): AlertBoard = with(alerts.filter { !it.isNeutral })

    /** The person wants to see this one. */
    fun picked(key: String): AlertBoard = if (this[key] == null) this else change(key) { it.copy(open = true) }.copy(topKey = key)

    /** It is over for everybody and never rings again. */
    fun over(key: String, now: Moment): AlertBoard = copy(ended = ended + (key to now)).with(alerts.filter { it.key != key })

    /** As if it had never been there. */
    fun without(key: String): AlertBoard = with(alerts.filter { it.key != key })

    /** A silent SOS begins on this phone: nothing rings and nothing shows any more. Help is already on its way, so no countdown either. */
    fun hushed(): AlertBoard = with(
        alerts.filter { it.kind != Kind.Crash }.map { it.copy(phase = if (it.waits) Phase.Quiet else it.phase, open = false, heldBack = true) },
    )

    /** Time has passed. */
    fun at(now: Moment): AlertBoard = with(
        alerts.map { if (it.phase == Phase.Ringing && it.ringLeftMs(now) <= 0) it.copy(phase = Phase.Quiet) else it }
            .map { if (it.isRead(now) || it.phase != Phase.Ringing && now - it.since >= it.ringMs + CARD_MS) it.copy(open = false) else it }
            .filter { it.open || it.phase == Phase.Ringing || now - it.since < it.keepMs },
    ).copy(ended = ended.filterValues { now - it < ENDED_MS })

    /** When [at] will change something again, or null. */
    fun nextMs(now: Moment): Long? = alerts.flatMap { alert ->
        val age = now - alert.since
        listOfNotNull(
            alert.ringLeftMs(now).takeIf { alert.phase == Phase.Ringing },
            (alert.ringMs + CARD_MS - age).takeIf { alert.open && alert.phase != Phase.Ringing },
            READ_MS.takeIf { alert.open && !alert.waits && alert.answer?.id != Alert.COMING },
            (alert.keepMs - age).takeIf { !alert.open },
        )
    }.minOrNull()?.coerceAtLeast(20)

    private fun change(key: String, how: (Alert) -> Alert): AlertBoard = with(alerts.map { if (it.key == key) how(it) else it })

    private fun replace(alert: Alert) = alerts.map { if (it.key == alert.key) alert else it }

    /**
     * Whose turn it is. Nobody should have the card pulled away while reaching for its button: it stays until it is
     * answered, unless something more urgent comes.
     */
    private fun with(new: List<Alert>): AlertBoard {
        val now = new.firstOrNull { it.key == topKey && it.open }
        val next = new.filter { it.open && it.waits }.minWithOrNull(compareBy({ it.kind.rank }, { it.phase != Phase.Ringing }))
        val top = when {
            now == null -> next ?: new.firstOrNull { it.open }
            next == null -> now
            !now.waits || next.kind.rank < now.kind.rank -> next
            // What is heard is what is seen.
            next.kind == now.kind && next.phase == Phase.Ringing && now.phase != Phase.Ringing -> next
            else -> now
        }
        return copy(alerts = new, topKey = top?.key)
    }

    /**
     * The next round of a siren can cross the answer on its way. An SOS is repeated only for people who have not
     * reacted: when it comes again after an answer, the person in danger has called again.
     */
    private fun ringsAgain(old: Alert, new: Alert): Boolean = when {
        old.message?.id == new.message?.id -> false
        old.kind == Kind.Due -> false
        else -> old.waits || old.kind.danger
    }

    private val Alert.keepMs: Long get() = if (kind.danger) DANGER_MS else KEEP_MS

    fun toJson(): JsonObject = buildJsonObject {
        put("v", 1)
        put("top", topKey?.let(::JsonPrimitive) ?: JsonNull)
        putJsonArray("alerts") { alerts.forEach { add(it.toJson()) } }
        put("ended", JsonObject(ended.mapValues { it.value.toJson() }))
    }

    companion object {
        /** So long a card stays after it has stopped ringing. */
        const val CARD_MS = 600_000L

        /** So long an alert is remembered, so that its next round is known as such. */
        const val KEEP_MS = 1_800_000L

        /** The server ends an SOS after twelve hours; until then its end may come. */
        const val DANGER_MS = 46_800_000L

        /** How often it is checked whether an answer has been read. */
        private const val READ_MS = 500L

        /** So long the end of one is remembered; the server gives up an alert earlier. */
        const val ENDED_MS = 3_600_000L

        fun parse(json: JsonObject?): AlertBoard = if (json?.int("v") != 1) AlertBoard() else AlertBoard(
            json.objects("alerts").mapNotNull(Alert::parse),
            json.text("top"),
            json.obj("ended").orEmpty().mapNotNull { (key, since) -> Moment.parse(since as? JsonObject)?.let { key to it } }.toMap(),
        )
    }
}
