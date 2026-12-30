package online.fambrella.core.internal.remind

import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.DeviceStorage
import online.fambrella.core.Envelope
import online.fambrella.core.Reminder
import online.fambrella.core.Reminders
import online.fambrella.core.internal.guarded
import online.fambrella.core.internal.store.Notes
import online.fambrella.core.objects
import online.fambrella.core.parseJsonObject

/** [Reminders]: keeps the [ReminderPlan], its states on disk and the one alarm for whatever comes next. */
internal class RemindersImpl(
    private val store: ReminderStore,
    private val files: DeviceStorage,
    private val scope: CoroutineScope,
    private val now: () -> Instant,
    private val host: Host,
) : Reminders {
    /** What the reminders need from the core. */
    interface Host : Notes {
        /** Wakes the phone at this moment of the server's clock, or not at all. */
        fun setAlarm(at: Instant?)

        /** A reminder is due. */
        fun ring(envelope: Envelope)

        /** A notification that was there before the phone restarted: shows it again without a sound. */
        suspend fun lay(envelope: Envelope)

        /** The same reminder says something else now: changes its notification without a sound, if it still lies there. */
        suspend fun reword(envelope: Envelope)

        /** Takes a notification away. */
        suspend fun remove(tag: String)
    }

    private val plan = ReminderPlan()
    private val turn = Mutex()
    private var timer: Job? = null
    private val _upcoming = MutableStateFlow<List<Reminder>>(emptyList())

    /** What the configuration contains, and what the person wants to see again later. */
    private var fromServer = emptyList<Reminder>()
    private var own = emptyList<Reminder>()

    override val upcoming: StateFlow<List<Reminder>> = _upcoming.asStateFlow()

    /**
     * Reads what happened before and starts with the reminders of the stored configuration. [layAgain] is true when
     * Android has lost all notifications, because the phone or the app is new since the last time.
     */
    suspend fun load(list: List<Reminder>, layAgain: Boolean): Unit = change {
        restore(guarded(::failed) { store.loadStates() }.orEmpty())
        val saved = guarded(::failed) { files.read(FILE) }?.let { parseJsonObject(String(it)) }
        own = saved?.objects("items").orEmpty().mapNotNull(Reminder::parse)
        fromServer = list
        replace(fromServer + own)
        patience = now().let { Patience(since = it.minus(ON_TIME), until = it.plus(HEAR_FIRST)) }
        if (layAgain) for (ring in lying(now())) {
            guarded(::failed) { if (!ring.reminder.urgent) ReminderPlan.envelope(ring, now())?.let { host.lay(it) } }
        }
    }

    /** Takes over the reminders of a new configuration. */
    suspend fun update(list: List<Reminder>): Unit = change {
        val reworded = reworded(list + own, now())
        fromServer = list
        patience = null
        replace(fromServer + own).forEach { host.remove(it) }
        for (ring in reworded) if (!ring.reminder.urgent) ReminderPlan.envelope(ring, now())?.let { host.reword(it) }
    }

    /** Rings whatever is due and plans the next alarm. Harmless at any time. */
    suspend fun look(): Unit = change { }

    override fun snooze(idOrTag: String, minutes: Int) {
        scope.launch {
            change { snooze(idOrTag, now().plus(Duration.ofMinutes(minutes.toLong())))?.let { host.remove(it.tag) } }
        }
    }

    override fun done(idOrTag: String) {
        scope.launch { change { done(idOrTag).map(Reminder::tag).distinct().forEach { host.remove(it) } } }
    }

    /** The same without touching the notification: it shows what becomes of the answer, or is gone already. */
    suspend fun answered(idOrTag: String): Unit = change { done(idOrTag) }

    /** Shows a notification once more after some minutes, no matter whether a reminder or the server made it. */
    suspend fun later(envelope: Envelope, minutes: Int): Unit = change {
        val until = now().plus(Duration.ofMinutes(minutes.toLong()))
        val known = ReminderPlan.idOf(envelope)?.let { snooze(it, until) ?: snooze(envelope.tag, until) }
        // A reminder may be over and gone by the time somebody asks for it again.
        val again = (if (known == null) ReminderPlan.later(envelope, until) else null) ?: return@change
        own = own.filter { it.id != again.id } + again
        keepOwn()
        replace(fromServer + own)
    }

    /** Forgets everything, for sign-out. */
    suspend fun clear(): Unit = change {
        fromServer = emptyList()
        own = emptyList()
        clear()
    }

    private suspend fun change(block: suspend ReminderPlan.() -> Unit): Unit = turn.withLock {
        plan.block()
        val moment = now()
        val rings = plan.due(moment)
        // Written down before it rings: a crash while ringing must not make it ring for ever.
        val (states, gone) = plan.takeChanges()
        guarded(::failed) { store.save(states, gone) }
        for (ring in rings) {
            host.note("reminder", "${ring.reminder.kind}, ${lateness(ring, moment)}")
            ReminderPlan.envelope(ring, moment)?.let(host::ring)
        }
        if (own.any { it.expiresAt <= moment }) {
            own = own.filter { it.expiresAt > moment }
            keepOwn()
        }
        _upcoming.value = plan.upcoming(moment)
        val next = plan.nextAt(moment)
        host.setAlarm(next)
        // The alarm works while the phone sleeps. While it is awake this is more punctual, above all when Android
        // does not allow exact alarms.
        timer?.cancel()
        timer = next?.let { at ->
            scope.launch {
                delay(Duration.between(moment, at).toMillis().coerceAtLeast(0) + 1)
                // On its own, because this very job is cancelled as soon as the next one is planned.
                scope.launch { look() }
            }
        }
    }

    private suspend fun keepOwn() {
        guarded(::failed) {
            if (own.isEmpty()) files.delete(FILE)
            else files.write(FILE, buildJsonObject { put("items", JsonArray(own.map(Reminder::raw))) }.toString().toByteArray())
        }
    }

    private fun lateness(ring: Ringing, moment: Instant): String =
        if (ring.count == 1) "${Duration.between(ring.reminder.at, moment).toMillis()} ms late" else "no. ${ring.count}"

    private fun failed(e: Throwable) = host.note("error", "reminders: ${e.javaClass.simpleName}")

    private companion object {
        const val FILE = "later"

        /** An alarm that starts the process may come this late and still means now. */
        val ON_TIME: Duration = Duration.ofMinutes(2)

        /** Long enough for the network after a restart, and nobody misses a minute of what is late anyway. */
        val HEAR_FIRST: Duration = Duration.ofMinutes(1)
    }
}
