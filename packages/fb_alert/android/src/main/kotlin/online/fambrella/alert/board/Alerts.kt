package online.fambrella.alert.board

import android.util.Log
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import online.fambrella.alert.AlertTypes
import online.fambrella.alert.Moment
import online.fambrella.alert.board.Alert.Phase
import online.fambrella.alert.board.Alert.Reply
import online.fambrella.core.Envelope
import online.fambrella.core.ReceiptState
import online.fambrella.core.text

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

    /** Waits until it can be heard after all, for as long as that takes. */
    suspend fun awaitHeard()

    /**
     * Puts up the notification, with [call] so that the card fills the screen of a phone nobody is using. Asks
     * [current] at the last moment, because it may have changed again by then. False when Android does not let us.
     */
    suspend fun show(alert: Alert, call: Boolean, current: () -> Boolean): Boolean

    fun hide(alert: Alert)

    fun receipt(envelopeId: String, state: ReceiptState)

    /** Sends the answer [id] and waits, if need be for minutes, for what becomes of it. */
    suspend fun send(alert: Alert, id: String, token: String): Reply

    /** Tells whoever is in danger that this person has seen it. */
    fun notice(token: String)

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
        if (!world.hushed) {
            // Whatever still rings is put up again: the notification may have gone with the process. The others are
            // only gone after a restart of the phone.
            val boot = world.now().boot
            state.value.alerts.filter { it.matters && (it.phase == Phase.Ringing || it.since.boot != boot) }
                .forEach { attempt { show(it, call = it.phase == Phase.Ringing) } }
        }
        restored.complete(Unit)
        while (true) {
            val nextMs = tick()
            withTimeoutOrNull(nextMs ?: Long.MAX_VALUE) { kick.receive() }
        }
    }

    /** Waits until what was there before a restart is known again. */
    suspend fun awaitRestored() = restored.await()

    /** An envelope that may ring. Returns whether the person has been told; false leaves it to the core. */
    suspend fun arrived(envelope: Envelope): Boolean {
        // What rings waits for nothing for long, not even for our own memory.
        withTimeoutOrNull(500) { restored.await() }
        val alert = Alert.of(envelope, world.now()) ?: return false
        val hushed = world.hushed
        // In one step with the new one: without any alert the card would close, and take the right to open again with it.
        val replaced = state.value.replacedBy(alert)
        change { it.arrived(alert, hushed) }
        replaced.forEach(world::hide)
        // Not on the board: it is over already.
        val now = state.value[alert.key] ?: return true
        return when {
            hushed -> {
                report(envelope, ReceiptState.Failed)
                true
            }
            now.phase == Phase.Answered -> {
                report(envelope, ReceiptState.Answered)
                true
            }
            now.phase == Phase.Quiet -> show(now, call = !now.isNeutral)
            else -> {
                val shown = scope.launch { attempt { show(now, call = true) } }
                val heard = attempt { world.isHeard() } == true
                report(envelope, if (heard) ReceiptState.Ringing else ReceiptState.Failed)
                if (!heard) scope.launch { attempt { reportLate(envelope, now) } }
                shown.join()
                heard || attempt { show(now, call = true) } == true
            }
        }
    }

    /** The phone was slow, or somebody ends the total silence while it rings: then this phone is reached after all. */
    private suspend fun reportLate(envelope: Envelope, alert: Alert) {
        withTimeoutOrNull(alert.ringLeftMs(world.now())) { world.awaitHeard() } ?: return
        val now = state.value[alert.key]
        if (now?.phase == Phase.Ringing && now.message?.id == envelope.id) report(envelope, ReceiptState.Ringing)
    }

    /** `sos.update`: whoever is in danger is somewhere else now. */
    fun moved(key: String, data: JsonObject) = change { it.moved(key, data) }

    /**
     * The person has pressed the answer [id], on the card or in the notification. Returns when it is known what became
     * of it; meanwhile the board says so.
     */
    suspend fun answer(key: String, id: String, token: String) {
        val alert = state.value[key]?.takeIf { it.answer == null } ?: return
        change { it.answered(key, id, world.now()) }
        alert.message?.let { report(it, ReceiptState.Answered) }
        follow(alert)
        val slow = scope.launch {
            delay(SLOW_MS)
            replied(key, Reply.Waiting)
        }
        val reply = attempt { world.send(alert, id, token) } ?: Reply.Waiting
        slow.cancel()
        replied(key, reply)
    }

    /** The server knows nothing of what this phone tells itself. */
    private fun report(envelope: Envelope, state: ReceiptState) {
        if (envelope.type != AlertTypes.REMINDER_TIMER) world.receipt(envelope.id, state)
    }

    private fun replied(key: String, reply: Reply) {
        val alert = state.value[key] ?: return
        change { it.replied(key, reply, world.now()) }
        follow(alert)
    }

    /** The sound goes, the alert stays. */
    fun silenced(key: String) {
        noticed(key)
        byHand(key) { it.silenced(key) }
    }

    /** The person has put the card away. */
    fun closed(key: String) {
        noticed(key)
        byHand(key) { it.closed(key) }
    }

    /**
     * The person has wiped the notification away: seen, and not wanted there. Only what must not be stopped by
     * accident comes back.
     */
    fun wiped(key: String) {
        noticed(key)
        val before = state.value[key] ?: return
        change { it.closed(key) }
        if (state.value[key] == before && before.phase == Phase.Ringing) scope.launch { attempt { show(before, call = false) } }
    }

    /** What nobody has answered shows itself anew: the way to the own SOS is taken now, or free again. */
    suspend fun callAgain() {
        val alert = state.value.run { sounding ?: top?.takeIf { it.waits } } ?: return
        attempt { show(alert, call = !alert.isNeutral) }
    }

    /** The person wants to see this one. */
    fun picked(key: String) = change { it.picked(key) }

    fun silenceAll() = state.value.alerts.filter { it.phase == Phase.Ringing }.forEach { silenced(it.key) }

    /** Whoever does anything with an alert has seen it, and whoever is in danger wants to know that. */
    fun noticed(key: String) {
        val alert = state.value[key]?.takeIf { it.kind == Alert.Kind.Sos && !it.noticed } ?: return
        change { it.noticed(key) }
        alert.data.text("seenToken")?.let(world::notice)
    }

    /** It is over for everybody. That may be known here before the alert itself. */
    fun over(key: String) {
        val alert = state.value[key]
        change { it.over(key, world.now()) }
        alert?.let(world::hide)
    }

    /**
     * The notification with this tag is gone: answered on it or on another device, or taken back. A card that was
     * answered here stays until it is over: the map and the call are still needed. So does a countdown.
     */
    fun tagOver(tag: String) = state.value.alerts.filter { it.tag == tag && it.waits && it.kind != Alert.Kind.Crash }
        .forEach { alert -> change { it.settled(alert.key) } }

    /** A silent SOS has begun on this phone, or is over. */
    fun hush(on: Boolean) {
        val there = state.value.alerts.filter { it.matters }
        if (on) {
            // Also a countdown after a crash: help is called already.
            change { it.hushed() }
            there.forEach(world::hide)
        } else {
            there.forEach { scope.launch { attempt { show(it, call = false) } } }
        }
    }

    /** This person calls for help themselves. Nobody asks any more whether they are well. */
    fun calledForHelp() = state.value.alerts.filter { !it.kind.isAboutOthers }.forEach(::forget)

    private fun forget(alert: Alert) {
        change { it.without(alert.key) }
        world.hide(alert)
    }

    /** The countdown after a suspected crash. A drill tells nobody. A second blow does not make it any longer. */
    fun startCrash(seconds: Int, drill: Boolean) {
        val alert = Alert.crash(seconds, drill, world.now())
        val running = state.value[Alert.CRASH]?.takeIf { it.phase == Phase.Ringing }
        if (running != null && (drill || !running.drill)) return
        change { it.without(alert.key).arrived(alert) }
        scope.launch { attempt { show(alert, call = true) } }
    }

    /** The countdown was answered, one way or the other. */
    fun endCrash() {
        forget(state.value[Alert.CRASH] ?: return)
    }

    /** Forgets everything, on sign-out. */
    suspend fun clear() {
        state.value.alerts.forEach(world::hide)
        change { AlertBoard() }
        attempt { world.save(AlertBoard().toJson()) }
    }

    private fun byHand(key: String, how: (AlertBoard) -> AlertBoard) {
        val before = state.value[key] ?: return
        change(how)
        if (state.value[key] != before) follow(before)
    }

    /** Lets the notification say what the board says. */
    private fun follow(before: Alert) {
        val now = state.value[before.key]
        if (now == null || !now.matters) world.hide(before) else scope.launch { attempt { show(now, call = false) } }
    }

    private suspend fun show(alert: Alert, call: Boolean): Boolean = world.show(alert, call) {
        val now = state.value[alert.key]
        now != null && now.phase == alert.phase && now.open == alert.open && now.answer == alert.answer && now.message?.id == alert.message?.id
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
        // One that is only forgotten here leaves its notification behind: nobody may have seen it yet.
        before.alerts.filter { old -> after[old.key]?.let { it.phase != old.phase || it.open != old.open } == true }.forEach(::follow)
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
    } catch (e: Exception) {
        // Something that was cancelled inside is a failure like any other. Only when we are to stop, we stop.
        currentCoroutineContext().ensureActive()
        Log.w("FbAlert", "An alert could not be handled completely: ${e.javaClass.simpleName}")
        null
    }

    private companion object {
        /** A crash whose countdown ran out while the phone was restarting still counts for this long. */
        const val LATE_MS = 900_000L

        /** After this long an answer is said to wait for a connection. */
        const val SLOW_MS = 8_000L
    }
}
