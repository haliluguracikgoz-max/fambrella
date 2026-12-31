package online.fambrella.wear

import android.util.Log
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.put
import online.fambrella.core.Action
import online.fambrella.core.Envelope
import online.fambrella.core.FbCoreApi
import online.fambrella.core.Priority
import online.fambrella.core.bool
import online.fambrella.core.obj
import online.fambrella.core.objects
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import online.fambrella.watchlink.AlertEnd
import online.fambrella.watchlink.WatchLink

/**
 * Sends on to the watch what cannot wait, and says when it is over. A watch that was away learns both when it is back,
 * also after a restart of the phone.
 */
internal class AlertPost(private val core: FbCoreApi, private val watches: Watches, private val clock: WatchClock) {
    /**
     * What there is to say under one notification tag. [told] is what each watch heard last about it: the id of the
     * envelope.
     */
    private data class Card(val envelope: Envelope, val over: Boolean, val told: Map<String, String>)

    private val turn = Mutex()
    private var cards: List<Card>? = null

    /** The ids of the alerts a watch is answering right now. */
    private val beingAnswered = MutableStateFlow<Set<String>>(emptySet())

    /** Sends it on. False when it is nothing for the watch. */
    suspend fun arrived(envelope: Envelope): Boolean {
        if (!envelope.isForTheWatch) {
            // On the phone it takes the place of the alert, for example the news that a timer is over.
            over(envelope.tag)
            return false
        }
        change { cards ->
            val before = cards.find { it.envelope.tag == envelope.tag }
            cards - setOfNotNull(before) + Card(envelope, over = false, before?.told.orEmpty())
        }
        return true
    }

    /** The notification with this tag is over on the phone. */
    suspend fun over(tag: String) {
        val ended = turn.withLock { cards().find { it.envelope.tag == tag } }?.envelope ?: return
        // When an SOS ends, the news of it takes the place of its card. The card must not go a moment earlier.
        if (ended.type == SOS_START) delay(HANDOVER_MS)
        beingAnswered.first { ended.id !in it }
        change { cards -> cards.map { if (it.envelope.id == ended.id) it.copy(over = true) else it } }
    }

    /** Tells the watches in reach what they do not know yet. */
    suspend fun catchUp() = change { it }

    /** The alert that [token] answers, or null when it is none we know. */
    suspend fun answeredBy(token: String): Envelope? =
        turn.withLock { cards().find { !it.over && token in it.envelope.tokens }?.envelope }

    /**
     * While [block] runs, a watch does not hear that this alert is over, even when the server is quicker than our answer:
     * it would close the card and have nothing left to say "sent" on.
     */
    suspend inline fun answering(alert: Envelope?, block: () -> Unit) {
        if (alert == null) return block()
        beingAnswered.update { it + alert.id }
        try {
            block()
        } finally {
            beingAnswered.update { it - alert.id }
        }
    }

    /** Nothing of the family stays behind after signing out. */
    suspend fun forget() = turn.withLock {
        cards = emptyList()
        core.storage.delete(FILE)
    }

    private suspend fun change(how: (List<Card>) -> List<Card>) = turn.withLock {
        val before = cards()
        val now = core.now()
        val next = tell(how(before).filter { it.endsAt > now }).filterNot { it.over && it.told.isEmpty() }
        if (next == before) return
        cards = next
        write(next)
    }

    private suspend fun tell(cards: List<Card>): List<Card> {
        if (cards.isEmpty()) return cards
        val inReach = watches.withApp().filter { it.inReach }.map { it.node }
        // During a silent SOS nothing on the wrist may ring. It hears about it as soon as that is over.
        val quiet = core.ports.alert?.quiet?.value == true
        return cards.map { card ->
            var told = card.told
            for (node in inReach) {
                if (card.over) {
                    if (node in told && watches.send(node, WatchLink.ALERT_END, WatchLink.encode(AlertEnd(card.envelope.tag)))) told = told - node
                } else if (!quiet && told[node] != card.envelope.id) {
                    if (watches.send(node, WatchLink.ALERT, clock.toWatch(card.envelope.raw.toString().encodeToByteArray()))) told = told + (node to card.envelope.id)
                }
            }
            card.copy(told = told)
        }
    }

    private suspend fun cards(): List<Card> = cards ?: read().also { cards = it }

    private suspend fun read(): List<Card> {
        val file = core.storage.read(FILE)?.decodeToString() ?: return emptyList()
        return parseJsonObject(file)?.objects("cards").orEmpty().mapNotNull { card ->
            val told = card.obj("told").orEmpty().mapNotNull { (node, id) -> (id as? JsonPrimitive)?.contentOrNull?.let { node to it } }
            Card(Envelope.parse(card.obj("envelope")) ?: return@mapNotNull null, card.bool("over") ?: false, told.toMap())
        }
    }

    private suspend fun write(cards: List<Card>) {
        val json = buildJsonObject {
            put("cards", JsonArray(cards.map { card ->
                buildJsonObject {
                    put("envelope", card.envelope.raw)
                    put("over", card.over)
                    put("told", JsonObject(card.told.mapValues { JsonPrimitive(it.value) }))
                }
            }))
        }
        try {
            core.storage.write(FILE, json.toString().encodeToByteArray())
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // It only matters after a restart.
            Log.w("fb_wear", "alerts not kept: ${e.javaClass.simpleName}")
        }
    }

    private companion object {
        const val FILE = "wear-alerts"
        const val SOS_START = "sos.start"
        const val HANDOVER_MS = 1_000L
        val LONGEST: Duration = Duration.ofHours(24)

        /** The same ones that the core marks, so that Android does not show their notifications on the watch as well. */
        val Envelope.isForTheWatch
            get() = !isQuiet && (priority == Priority.Critical || type == "sos.end" || type == "checkin.ask")

        /** Whoever is the danger may stand next to the wearer, so nothing of a silent SOS that comes quietly travels there. */
        val Envelope.isQuiet get() = data.bool("quiet") == true

        val Card.endsAt: Instant get() = envelope.expiresAt ?: envelope.at?.plus(LONGEST) ?: Instant.MAX

        /** Everything that can answer it. */
        val Envelope.tokens: Set<String>
            get() = setOfNotNull(
                data.text("answerToken"), data.text("okToken"), data.text("helpToken"), data.text("comingToken"), data.text("seenToken"),
            ) + notify?.actions.orEmpty().filterIsInstance<Action.Server>().map { it.token }
    }
}
