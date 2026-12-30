package online.fambrella.alert.sos

import android.util.Log
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import online.fambrella.alert.BuildConfig
import online.fambrella.alert.Moment
import online.fambrella.alert.sos.SosRecord.Sms
import online.fambrella.core.LocPoint
import online.fambrella.core.OwnSos
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.core.text

/** What an SOS needs from the phone. [PhoneWorld] is the real one, the tests play it. */
internal interface SosWorld {
    /** The clock that waiting is measured with. */
    fun now(): Moment

    /** The time on the server's clock. */
    fun time(): Instant

    fun setup(): SosSetup

    suspend fun load(): SosRecord?

    /** Returns when it is safely on disk. Null deletes it. */
    suspend fun save(record: SosRecord?)

    /** Hands the call to the queue; it takes the place of an earlier one that was not sent yet. */
    suspend fun tell(id: String, body: JsonObject)

    /** Withdraws a start that was not sent yet and says that it is over. The server knows it as [knownAs]. */
    suspend fun tellEnd(id: String, knownAs: String, reason: SosEnd)

    /** Whether the queue still has a call for this SOS. */
    suspend fun isTelling(id: String): Boolean

    /** The newest position there is, without waiting. */
    fun place(): LocPoint?

    /** Looks for a new position for some seconds. Null at once where there is none to be had. */
    suspend fun findPlace(): LocPoint?

    /** Whether the phone can send SMS by itself. */
    val direct: Boolean

    /** Airplane mode. */
    val radioOff: Boolean

    /** Hands a message to the phone network and returns the number of its parts. The result comes back as an event. */
    fun send(record: SosRecord, sms: Sms): Int

    /** Keeps the phone awake for a while and wakes it up again at that time. Null: nothing to wait for. */
    fun awake(record: SosRecord?, againMs: Long?)
}

/**
 * Carries out what [SosPlan] says, one step after the other and always in this order: remember, then do. Everything
 * that happens comes in from any thread, changes the record at once and wakes the loop.
 */
internal class SosDriver(
    private val world: SosWorld,
    private val scope: CoroutineScope,
    /** What is known about an SOS from before a restart until its record has been read. */
    private val marked: OwnSos? = null,
) {
    private val record = MutableStateFlow<SosRecord?>(null)
    private val kick = Channel<Unit>(Channel.CONFLATED)
    private val restored = CompletableDeferred<Unit>()
    private var saved: SosRecord? = null
    private var search: Job? = null

    /** The SOS as the native screens show it, also for a while after its end. */
    val current: StateFlow<SosRecord?> = record

    /** For the other plugins: null as soon as it is over. */
    val sos = MutableStateFlow(marked)

    /** True while nothing on this phone may give the person away. */
    val quiet = MutableStateFlow(marked?.kind == SosKind.Silent)

    /** Messages that the person has to send from the SMS app. */
    val byHand = MutableStateFlow<List<Sms>>(emptyList())

    /** Reads what was left over, then works for as long as the process lives. */
    suspend fun run() {
        val stored = attempt { world.load() }
        saved = stored
        // A call that got lost with the process is made again.
        val lost = stored?.over == false && stored.accepted == null && attempt { world.isTelling(stored.id) } != true
        // Unless a new one has begun meanwhile: whoever asks for help does not wait for the disk.
        val first = synchronized(this) {
            (record.value == null).also { if (it) set(if (lost) stored?.copy(told = null) else stored) }
        }
        if (!first) stored?.let { sayOver(it) }
        if (record.value?.let { !it.over && !SosPlan.isFound(it) } == true) look()
        restored.complete(Unit)
        while (true) {
            val againMs = step()
            withTimeoutOrNull(againMs ?: Long.MAX_VALUE) { kick.receive() }
        }
    }

    /** Waits until an SOS from before a restart is known again. */
    suspend fun awaitRestored() = restored.await()

    /**
     * Starts an SOS, or makes the running one louder, and returns its id. Only the person's own cry for help makes a
     * silent one loud; a crash that the phone suspects meanwhile does not.
     */
    fun start(kind: SosKind, note: String?, id: String?, at: Instant?): String {
        // Nobody may be asked to wait for help, but a second SOS next to one from before a restart helps nobody either.
        if (marked != null && !restored.isCompleted) runBlocking { withTimeoutOrNull(1500) { restored.await() } }
        val asked = at ?: world.time()
        val started = synchronized(this) {
            val before = record.value
            val running = before?.takeIf { !it.over }
            if (before?.over == true) scope.launch { sayOver(before) }
            val next = when {
                running == null -> SosRecord(
                    id = id ?: UUID.randomUUID().toString(), kind = kind, askedAt = asked, began = world.now(),
                    name = world.setup().myName, note = note?.trim()?.take(NOTE)?.takeIf(String::isNotEmpty), point = world.place(),
                )
                kind != SosKind.Sos -> running
                else -> SosPlan.louder(running, asked, world.now()).let { if (it.note == null && note != null) it.copy(note = note.take(NOTE)) else it }
            }
            set(next)
            next
        }
        say("asked for")
        kick.trySend(Unit)
        look()
        return started.shownId
    }

    /** Ends the SOS with this id. One that is not from this phone is ended on the server alone. */
    fun end(id: String, reason: SosEnd) {
        if (record.value?.isCalled(id) == true) {
            change(id) { SosPlan.ended(it, reason, world.time(), world.now()) }
        } else {
            scope.launch { attempt { world.tellEnd(id, id, reason) } }
        }
    }

    /** The server has taken the call. */
    fun answered(id: String, answer: JsonElement?) {
        say("the server has it")
        change(id) { SosPlan.answered(it, answer, world.setup(), world.time(), world.now()) }
    }

    /** The server does not want the call. */
    fun refused(id: String) {
        say("the server refuses")
        change(id) { SosPlan.refused(it) }
    }

    /** `sos.reach`. */
    fun reached(data: JsonObject) = change { SosPlan.reached(it, data, world.setup(), world.now()) }

    /** `sos.end` for the SOS of this phone: it is over, and somebody else said so. */
    fun endedElsewhere(data: JsonObject) =
        change { if (it.isCalled(data.text("sosId"))) SosPlan.endedElsewhere(it, data, world.setup(), world.time(), world.now()) else it }

    /** The configuration names another SOS than ours, or none. Whether ours is over, only the server can say. */
    fun doubted() = change { if (it.accepted != null && !it.over) it.copy(told = null) else it }

    /** What became of a message. */
    fun smsResult(id: String, key: String, state: Sms.State) {
        say("message ${state.name}")
        change(id) { SosPlan.result(it, key, state, world.now()) }
    }

    /** The person has sent a message from the SMS app, or at least opened it there. */
    fun sentByHand(key: String) = change { SosPlan.result(it, key, Sms.State.Handed, world.now()) }

    /** Airplane mode is off, or a SIM is ready again. */
    fun radioBack() {
        change { SosPlan.radioBack(it) }
        wake()
    }

    /** Something in the surroundings has changed: look whether there is something to do. */
    fun wake() {
        kick.trySend(Unit)
    }

    /**
     * This phone is signed out. An SOS that runs goes on by text message, and whoever has got one also hears that it is
     * over. Everything else is forgotten, but not before the server has heard "I am safe": what still waits to be sent
     * goes with the account.
     */
    suspend fun clear() {
        withTimeoutOrNull(HEARD_MS) { while (isEndUnheard()) delay(100) }
        change { SosPlan.cutOff(it, world.setup(), world.now()) }
        if (record.value?.let { !it.over || it.sms.isNotEmpty() } == true) return
        synchronized(this) { set(null) }
        saved = null
        search?.cancel()
        attempt { world.save(null) }
        world.awake(null, null)
    }

    private suspend fun isEndUnheard(): Boolean {
        val r = record.value ?: return false
        return r.ending != null && (!r.ending.told || attempt { world.isTelling(r.id) } == true)
    }

    /** All files of the app are gone; what goes on has to be written once more. */
    fun writeAgain() {
        saved = null
        wake()
    }

    /** The next one has begun before the server has heard that this one is over. */
    private suspend fun sayOver(r: SosRecord) {
        r.ending?.takeIf { !it.told }?.let { attempt { world.tellEnd(r.id, r.shownId, it.reason) } }
    }

    private suspend fun step(): Long? {
        while (true) {
            val around = SosPlan.Around(search?.isActive == true, world.direct, world.radioOff)
            val next = synchronized(this) {
                record.value?.let { r -> SosPlan.next(r, world.setup(), around, world.now()).also { set(it.record) } }
            }
            byHand.value = next?.byHand.orEmpty()
            if (next == null) {
                remember(null)
                world.awake(null, null)
                return null
            }
            remember(next.record)
            val id = next.record.id
            when {
                next.done -> synchronized(this) { if (record.value == next.record) set(null) }
                next.tellEnd -> {
                    val reason = next.record.ending?.reason ?: SosEnd.Safe
                    if (attempt { world.tellEnd(id, next.record.shownId, reason) } == null) delay(5000)
                    else change(id) { r -> r.copy(ending = r.ending?.let { if (it.reason == reason) it.copy(told = true) else it }) }
                }
                next.tell -> {
                    locate(id)
                    val r = record.value?.takeIf { it.id == id } ?: continue
                    trace("the call leaves")
                    val handed = attempt { world.tell(id, SosPlan.body(r)) } != null
                    // A call that could not even be kept for later is as good as a server that says no.
                    change(id) { (if (handed) it else SosPlan.refused(it)).copy(told = SosPlan.told(r, world.now())) }
                }
                next.send.isNotEmpty() -> next.send.forEach { send(id, it) }
                else -> {
                    world.awake(next.record, next.againMs)
                    return next.againMs
                }
            }
        }
    }

    private suspend fun send(id: String, sms: Sms) {
        locate(id)
        change(id) { SosPlan.sending(it, sms, world.now()) }
        val r = record.value?.takeIf { it.id == id } ?: return
        // On disk first: after a crash right here the message is tried again instead of being forgotten.
        remember(r)
        val parts = attempt { world.send(r, sms) }
        say("message given to the network in $parts parts")
        change(id) { if (parts == null) SosPlan.result(it, sms.key, Sms.State.Waiting, world.now()) else SosPlan.cut(it, sms.key, parts) }
    }

    /** Takes the newest position, not the one from the beginning. */
    private fun locate(id: String) {
        world.place()?.let { point -> change(id) { SosPlan.located(it, point) } }
    }

    /** Looks for an exact position of right now, for about a minute. */
    private fun look() {
        if (search?.isActive == true) return
        search = scope.launch {
            repeat(ROUNDS) {
                val began = world.now()
                val point = attempt { world.findPlace() }
                val tookMs = world.now() - began
                val r = record.value?.takeIf { !it.over } ?: return@launch
                if (point != null) change(r.id) { SosPlan.located(it, point) }
                val found = record.value?.let(SosPlan::isFound) != false
                say("${if (found) "place" else if (point != null) "rough place" else "no place"} after $tookMs ms")
                // Whoever says at once that there is none will say so again: location is switched off.
                if (found || point == null && tookMs < 1000) return@launch
                // A rough place comes at once and again and again, an exact one needs its time.
                delay((ROUND_MS - tookMs).coerceAtLeast(0))
            }
        }.also { job -> job.invokeOnCompletion { wake() } }
    }

    private suspend fun remember(now: SosRecord?) {
        if (now == saved) return
        attempt { world.save(now) }
        saved = now
    }

    /** A full disk or a broken service must never keep the next step from happening. */
    private suspend fun <T> attempt(what: suspend () -> T): T? = try {
        what()
    } catch (e: Exception) {
        // Something that was cancelled inside is a failure like any other. Only when this phone stops, we stop.
        currentCoroutineContext().ensureActive()
        Log.w(TAG, "A step of the SOS failed: ${e.javaClass.simpleName}")
        null
    }

    private fun change(id: String? = null, how: (SosRecord) -> SosRecord) {
        synchronized(this) {
            val r = record.value ?: return
            if (id != null && !r.isCalled(id)) return
            val changed = how(r)
            if (changed == r) return
            set(changed)
        }
        kick.trySend(Unit)
    }

    /** Whoever has a cable reads Android's log hours later. So in a release nothing there tells of a silent SOS. */
    private fun say(what: String) {
        if (BuildConfig.DEBUG || record.value?.loud != false) Log.i(TAG, "sos: $what")
    }

    private fun set(new: SosRecord?) {
        record.value = new
        quiet.value = new != null && !new.over && !new.loud
        sos.value = new?.takeIf { !it.over }?.let { SosView.own(it, world.setup()) }
    }

    private companion object {
        const val TAG = "FbAlert"
        const val NOTE = 500
        const val ROUNDS = 6
        const val ROUND_MS = 10_000L

        /** The core gives a plugin five seconds to say good-bye. */
        const val HEARD_MS = 4000L
    }
}
