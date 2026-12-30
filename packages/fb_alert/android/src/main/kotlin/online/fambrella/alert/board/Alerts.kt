package online.fambrella.alert.board

import android.util.Log
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import online.fambrella.alert.Moment
import online.fambrella.alert.board.Alert.Phase
import online.fambrella.core.Envelope
import online.fambrella.core.ReceiptState

/** What alerts need from the phone. [PhoneAlerts] is the real one, the tests play it. */
internal interface AlertWorld {
    fun now(): Moment

    suspend fun load(): JsonObject?
    suspend fun save(board: JsonObject)

    /** A silent SOS runs on this phone: nothing may ring or show itself. */
    val hushed: Boolean

    /** Lets this one be heard and felt, or none. The same one again changes nothing. */
    fun ring(alert: Alert?)

    /** Waits until it can really be heard. False when that is impossible or takes too long. */
    suspend fun isHeard(): Boolean

    /**
     * Puts up the notification, with [call] so that the card fills the screen of a phone nobody is using. False when
     * Android does not let us.
     */
    suspend fun show(alert: Alert, call: Boolean): Boolean

    fun hide(alert: Alert)

    fun receipt(envelopeId: String, state: ReceiptState)

    /** Nobody has answered the countdown after a crash. */
    fun crashed()
}

/** Everything that rings on this phone: what arrives, what the person does with it, and when it stops by itself. */
internal class Alerts(private val world: AlertWorld, private val scope: CoroutineScope) {
    private val state = MutableStateFlow(AlertBoard())
    private val kick = Channel<Unit>(Channel.CONFLATED)
    private val restored = CompletableDeferred<Unit>()
    private var saved: AlertBoard? = null

    val board: StateFlow<AlertBoard> = state

    /** Takes up what was there before a restart, then works for as long as the process lives. */
    suspend fun run() {
        val before = AlertBoard.parse(attempt { world.load() })
        saved = before
        change { it.joined(before, world.hushed) }
        // What still rings is put up again: the notification may have gone with the process.
        state.value.alerts.filter { it.phase == Phase.Ringing }.forEach { world.show(it, call = true) }
        restored.complete(Unit)
        while (true) {
            val nextMs = tick()
            withTimeoutOrNull(nextMs ?: Long.MAX_VALUE) { kick.receive() }
        }
    }

    /** An envelope that may ring. Returns whether the person has been told; false leaves it to the core. */
    suspend fun arrived(envelope: Envelope): Boolean {
        // What rings waits for nothing for long, not even for our own memory.
        withTimeoutOrNull(500) { restored.await() }
        val alert = Alert.of(envelope, world.now()) ?: return false
        val hushed = world.hushed
        change { it.arrived(alert, hushed) }
        // Not on the board: it is over already.
        val now = state.value[alert.key] ?: return true
        return when {
            hushed -> {
                world.receipt(envelope.id, ReceiptState.Failed)
                true
            }
            now.phase == Phase.Answered -> {
                world.receipt(envelope.id, ReceiptState.Answered)
                true
            }
            now.phase == Phase.Quiet -> world.show(now, call = true)
            else -> {
                val shown = scope.launch { attempt { world.show(now, call = true) } }
                val heard = attempt { world.isHeard() } == true
                world.receipt(envelope.id, if (heard) ReceiptState.Ringing else ReceiptState.Failed)
                shown.join()
                heard || attempt { world.show(now, call = true) } == true
            }
        }
    }

    /** `sos.update`: whoever is in danger is somewhere else now. */
    fun moved(key: String, data: JsonObject) = change { it.moved(key, data) }

    /** The person has answered. With [stays] the card is not finished yet. */
    fun answered(key: String, stays: Boolean = false) {
        val alert = state.value[key] ?: return
        change { it.answered(key, stays) }
        alert.message?.let { world.receipt(it.id, ReceiptState.Answered) }
        val now = state.value[key]
        if (now?.open == true) scope.launch { attempt { world.show(now, call = false) } } else world.hide(alert)
    }

    /** The sound goes, the alert stays. */
    fun silenced(key: String) = quietly(key) { it.silenced(key) }

    /** The person has put the card away. */
    fun closed(key: String) = quietly(key) { it.closed(key) }

    fun picked(key: String) = change { it.picked(key) }

    fun silenceAll() = state.value.alerts.filter { it.phase == Phase.Ringing }.forEach { silenced(it.key) }

    /** It is over for everybody. That may be known here before the alert itself. */
    fun over(key: String) {
        val alert = state.value[key]
        change { it.over(key, world.now()) }
        alert?.let(world::hide)
    }

    /**
     * The notification with this tag is gone: answered on it, on another device, or taken back. A card that was
     * answered here stays until it is over: the map and the call are still needed.
     */
    fun tagOver(tag: String) = state.value.alerts.filter { it.tag == tag && it.waits }.forEach { alert -> change { it.answered(alert.key) } }

    /** A silent SOS has begun on this phone, or is over. */
    fun hush(on: Boolean) {
        val waiting = state.value.alerts.filter { it.waits }
        if (on) {
            // Also a countdown after a crash: help is called already.
            change { it.hushed() }
            waiting.forEach(world::hide)
        } else {
            waiting.forEach { scope.launch { attempt { world.show(it, call = false) } } }
        }
    }

    /** The countdown after a suspected crash. A drill tells nobody. */
    fun startCrash(seconds: Int, drill: Boolean) {
        val alert = Alert.crash(seconds, drill, world.now())
        change { it.without(alert.key).arrived(alert) }
        scope.launch { attempt { world.show(alert, call = true) } }
    }

    /** The countdown was answered, one way or the other. */
    fun endCrash() {
        val crash = state.value[Alert.CRASH] ?: return
        change { it.without(crash.key) }
        world.hide(crash)
    }

    suspend fun clear() {
        state.value.alerts.forEach(world::hide)
        change { AlertBoard() }
        attempt { world.save(AlertBoard().toJson()) }
    }

    private fun quietly(key: String, how: (AlertBoard) -> AlertBoard) {
        change(how)
        state.value[key]?.let { scope.launch { attempt { world.show(it, call = false) } } }
    }

    /** Lets time pass, remembers, and says when to look again. */
    private suspend fun tick(): Long? {
        val now = world.now()
        val before = state.value
        before[Alert.CRASH]?.takeIf { it.phase == Phase.Ringing && it.ringLeftMs(now) <= 0 }?.let { crash ->
            endCrash()
            // After a restart much later nobody waits for this answer any more.
            if (!crash.drill && now - crash.since < crash.ringMs + LATE_MS) world.crashed()
        }
        change { it.at(now) }
        val after = state.value
        before.alerts.filter { it.phase == Phase.Ringing && after[it.key]?.phase == Phase.Quiet }
            .forEach { attempt { world.show(after[it.key]!!, call = false) } }
        if (after != saved) {
            attempt { world.save(after.toJson()) }
            saved = after
        }
        return after.nextMs(world.now())
    }

    private fun change(how: (AlertBoard) -> AlertBoard) {
        synchronized(this) {
            val before = state.value
            val after = how(before)
            if (after == before) return
            state.value = after
            world.ring(after.sounding)
        }
        kick.trySend(Unit)
    }

    private suspend fun <T> attempt(what: suspend () -> T): T? = try {
        what()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        Log.w("FbAlert", "An alert could not be handled completely: ${e.javaClass.simpleName}")
        null
    }

    private companion object {
        /** A crash whose countdown ran out while the phone was restarting still counts for this long. */
        const val LATE_MS = 900_000L
    }
}
