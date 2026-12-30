package online.fambrella.core.internal.inbox

import java.util.concurrent.ConcurrentHashMap
import kotlin.coroutines.CoroutineContext
import kotlin.coroutines.EmptyCoroutineContext
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.Envelope
import online.fambrella.core.EnvelopeHandler
import online.fambrella.core.Priority
import online.fambrella.core.ReceiptState
import online.fambrella.core.internal.WakeLocks
import online.fambrella.core.internal.guarded
import online.fambrella.core.internal.store.Notes
import online.fambrella.core.text

/**
 * Everything the server sends to this phone goes through here: written down, confirmed, handled exactly once, also
 * when the app is killed in between.
 */
internal class Inbox(
    private val store: InboxStore,
    private val scope: CoroutineScope,
    private val locks: WakeLocks?,
    private val serverNow: () -> Long,
    private val host: Host,
    /** Where everything that is not critical is handled, so that it can hold up no thread that an emergency needs. */
    private val ordinary: CoroutineContext = EmptyCoroutineContext,
) {
    /** What the inbox needs from the core. */
    interface Host : Notes {
        /** Tells the server that these have arrived. */
        fun confirm(ids: List<String>)

        /** Tells the server what became of an envelope. */
        fun report(id: String, state: ReceiptState)

        /** Handles the types that belong to the core itself. Returns true when nothing is left to do. */
        suspend fun handleOwn(envelope: Envelope): Boolean

        /** Nobody has taken it over: shows the plain notification. Returns what became of it. */
        suspend fun show(envelope: Envelope): ReceiptState
    }

    private val recent = RecentIds()
    private val handlers = ConcurrentHashMap<String, EnvelopeHandler>()

    /** Takes critical envelopes whose type has no handler. */
    @Volatile
    var critical: EnvelopeHandler? = null
    private val tails = HashMap<String, Job>()
    private val silent = ConcurrentHashMap<String, Job>()
    private val pluginsReady = CompletableDeferred<Unit>()
    private val resumed = CompletableDeferred<Unit>()
    private val _envelopes = MutableSharedFlow<Envelope>(extraBufferCapacity = 64)

    /** Every envelope once, after it was handled. */
    val envelopes: SharedFlow<Envelope> = _envelopes.asSharedFlow()

    /** Takes over types. */
    fun handle(types: Set<String>, handler: EnvelopeHandler) {
        for (type in types) handlers[type] = handler
    }

    /** All plugins have had the chance to register their handlers. */
    fun onPluginsReady() {
        pluginsReady.complete(Unit)
    }

    /** Envelopes from the server. Returns at once; the phone stays awake until they are handled. */
    fun receive(items: List<JsonObject>) {
        if (items.isEmpty()) return
        val held = locks?.take("inbox")
        scope.launch {
            try {
                items.mapNotNull { accept(it) }.forEach { it.join() }
            } finally {
                held?.release()
            }
        }
    }

    /** Something this phone tells itself, for example a reminder. Goes the same way, without the server. */
    fun receiveLocal(envelope: Envelope) {
        if (!recent.add(envelope.id)) return
        val held = locks?.take("inbox")
        scope.launch {
            try {
                inOrder(envelope) { process(envelope, local = true) }.join()
            } finally {
                held?.release()
            }
        }
    }

    /** Handles what the process died over the last time. New envelopes wait until this has been called. */
    suspend fun resume() {
        val left = guarded(::failed) { store.unfinished(MAX_TRIES) }.orEmpty()
        for (json in left) {
            val envelope = Envelope.parse(json)?.takeIf { recent.add(it.id) } ?: continue
            host.note("resumed", envelope.type)
            listenFor(envelope)
            inOrder(envelope) { process(envelope, local = false) }
        }
        resumed.complete(Unit)
    }

    /** Somebody has told the server what became of an envelope: nobody has to wait for its sound any longer. */
    fun onReceipt(id: String, state: ReceiptState) {
        if (state != ReceiptState.Delivered && state != ReceiptState.Shown) silent.remove(id)?.cancel()
    }

    /** Forgets everything, for sign-out. */
    fun clear() {
        recent.clear()
        silent.values.forEach(Job::cancel)
        silent.clear()
    }

    /** Whoever plays the sound says so. When nobody does, the server has to know that this phone stays silent. */
    private fun listenFor(envelope: Envelope) {
        if (!InboxRules.hasToRing(envelope) || InboxRules.judge(envelope, serverNow()) == InboxRules.Verdict.TooLate) return
        silent[envelope.id] = scope.launch {
            delay(RING_MS)
            if (silent.remove(envelope.id) == null) return@launch
            host.note("silent", envelope.type)
            host.report(envelope.id, ReceiptState.Failed)
        }
    }

    private suspend fun accept(json: JsonObject): Job? {
        withTimeoutOrNull(STORE_MS) { resumed.await() }
        // Whatever has an id gets confirmed, even when it makes no sense: otherwise the server sends it for ever.
        val id = json.text("id")?.takeIf(String::isNotBlank) ?: return null
        val envelope = Envelope.parse(json)
        if (envelope == null) {
            host.confirm(listOf(id))
            host.report(id, ReceiptState.Failed)
            host.note("unreadable", "envelope")
            return null
        }
        if (!recent.add(id)) {
            host.confirm(listOf(id))
            return null
        }
        // Written down first and confirmed then: from the confirmation on nobody sends it again. When the disk does
        // not work, the person is told anyway.
        val new = guarded(::failed) { withTimeoutOrNull(STORE_MS) { store.remember(id, json, serverNow(), first = envelope.priority == Priority.Critical) } } ?: true
        host.confirm(listOf(id))
        if (!new) return null
        listenFor(envelope)
        return inOrder(envelope) { process(envelope, local = false) }
    }

    /** Runs [work] after everything that came before about the same subject. */
    private fun inOrder(envelope: Envelope, work: suspend () -> Unit): Job {
        val subject = InboxRules.subject(envelope)
        synchronized(tails) {
            val before = tails[subject]
            val job = scope.launch(if (envelope.priority == Priority.Critical) EmptyCoroutineContext else ordinary) {
                before?.join()
                work()
            }
            tails[subject] = job
            job.invokeOnCompletion { synchronized(tails) { if (tails[subject] === job) tails.remove(subject) } }
            return job
        }
    }

    private suspend fun process(envelope: Envelope, local: Boolean) {
        if (InboxRules.judge(envelope, serverNow()) == InboxRules.Verdict.TooLate) {
            host.note("too late", envelope.type)
        } else {
            val state = tell(envelope)
            if (!local && envelope.notify != null) host.report(envelope.id, state)
            _envelopes.tryEmit(envelope)
        }
        if (!local) guarded(::failed) { store.handled(envelope.id) }
    }

    private suspend fun tell(envelope: Envelope): ReceiptState {
        if (guarded(::failed) { host.handleOwn(envelope) } == true) return ReceiptState.Shown
        withTimeoutOrNull(PLUGINS_MS) { pluginsReady.await() }
        val handler = handlers[envelope.type] ?: critical.takeIf { envelope.priority == Priority.Critical }
        if (handler != null) {
            val done = guarded(::failed) { withTimeoutOrNull(HANDLER_MS) { handler.onEnvelope(envelope) } }
            if (done == true) return ReceiptState.Shown
            if (done == null) host.note("handler failed", envelope.type)
        }
        return guarded(::failed) { host.show(envelope) } ?: ReceiptState.Failed
    }

    private fun failed(e: Throwable) = host.note("error", e.javaClass.simpleName)

    private companion object {
        const val MAX_TRIES = 3
        const val STORE_MS = 1_500L
        const val PLUGINS_MS = 5_000L
        const val HANDLER_MS = 10_000L

        /** After this the server has to know whether it rings, see `docs/api/device.md` "Reached". */
        const val RING_MS = 3_000L
    }
}
