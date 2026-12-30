package online.fambrella.core.internal.queue

import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.Delivery
import online.fambrella.core.HttpResult
import online.fambrella.core.OutboundQueue
import online.fambrella.core.QueueResult
import online.fambrella.core.internal.guarded

/**
 * [OutboundQueue]. One coroutine owns the [QueueRules] and does everything in order; sending happens beside it.
 * Writing to disk and sending start at the same time, so an emergency never waits for the disk.
 */
internal class Outbox(
    private val store: OutboxStore,
    private val scope: CoroutineScope,
    private val serverNow: () -> Long,
    private val elapsed: () -> Long,
    private val online: () -> Boolean,
    private val send: suspend (OutCall) -> HttpResult,
    private val listener: Listener,
    private val rules: QueueRules = QueueRules(),
) : OutboundQueue {
    /** What the outbox tells its owner. */
    interface Listener {
        /** After every step: when it wants to go on by itself (null: nothing to do or no network), and how it looks. */
        fun onWaiting(nextAt: Long?, urgent: Boolean, trouble: Boolean)

        /** Reading or writing the disk failed. */
        fun onStoreError(e: Throwable)
    }

    private sealed interface Step {
        class Add(val call: OutCall, val replace: Boolean, val ticket: Pending) : Step
        class Answer(val call: OutCall, val result: HttpResult) : Step
        class Cancel(val key: String) : Step
        class Ask(val key: String, val answer: CompletableDeferred<Boolean>) : Step
        class Clear(val done: CompletableDeferred<Unit>) : Step
        data object Free : Step
        data object Look : Step
    }

    private class Pending(val stored: CompletableDeferred<Unit>, val end: CompletableDeferred<Delivery>) : OutboundQueue.Ticket {
        override suspend fun stored() = stored.await()
        override suspend fun await(timeout: Duration): Delivery =
            withTimeoutOrNull(timeout.toMillis()) { end.await() } ?: Delivery.Waiting
    }

    private val steps = Channel<Step>(Channel.UNLIMITED)
    private val busy = MutableStateFlow(false)
    private val tickets = HashMap<Long, Pending>()
    private var lastId = 0L
    private val finished = MutableSharedFlow<QueueResult>(extraBufferCapacity = 64, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    private val _ends = MutableSharedFlow<End>(extraBufferCapacity = 64, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    override val results: SharedFlow<QueueResult> = finished.asSharedFlow()

    /** What became of a call. */
    class End(val call: OutCall, val delivery: Delivery)

    /** The same as [results], for the core. */
    val ends: SharedFlow<End> = _ends.asSharedFlow()

    /** Reads what waited from before and starts sending. */
    fun start() {
        scope.launch { run() }
    }

    override fun enqueue(
        path: String,
        body: JsonObject,
        key: String,
        expiresAt: Instant?,
        urgent: Boolean,
        replace: Boolean,
    ): OutboundQueue.Ticket {
        val now = serverNow()
        val call = OutCall(0, key, path, body, urgent, now, expiresAt?.toEpochMilli() ?: (now + DEFAULT_LIFE_MS))
        return Pending(CompletableDeferred(), CompletableDeferred()).also { steps.trySend(Step.Add(call, replace, it)) }
    }

    override suspend fun isPending(key: String): Boolean =
        CompletableDeferred<Boolean>().also { steps.trySend(Step.Ask(key, it)) }.await()

    override fun cancel(key: String) {
        steps.trySend(Step.Cancel(key))
    }

    /** The way to the server is free again: try everything now. */
    fun retryNow() {
        steps.trySend(Step.Free)
    }

    /** Look whether something is due. */
    fun look() {
        steps.trySend(Step.Look)
    }

    /** Waits until nothing is on its way any more and nothing urgent is left. */
    suspend fun settled() {
        // Everything asked for before this has begun when the answer comes.
        isPending("")
        busy.first { !it }
    }

    /** Gives up everything, for sign-out. */
    suspend fun clear() {
        CompletableDeferred<Unit>().also { steps.trySend(Step.Clear(it)) }.await()
    }

    private suspend fun run() {
        val old = disk { store.load() }.orEmpty()
        old.forEach { rules.add(it, replace = false) }
        lastId = old.maxOfOrNull(OutCall::id) ?: 0
        forward()
        while (true) {
            val wait = rules.nextAt(online())?.let { (it - elapsed()).coerceAtLeast(0) }
            val step = if (wait == null) steps.receive() else withTimeoutOrNull(wait) { steps.receive() } ?: Step.Look
            handle(step)
            forward()
        }
    }

    private suspend fun handle(step: Step) {
        when (step) {
            is Step.Add -> {
                // Numbered here and not when it was asked for: by now the calls from before a restart are known, and
                // a new one must neither take the number of an old one nor overtake it.
                val call = step.call.copy(id = ++lastId)
                tickets[call.id] = step.ticket
                giveUp(rules.add(call, step.replace), Delivery.Expired)
                // Sent first, then written: see the class comment.
                fly()
                disk { store.insert(call) }
                step.ticket.stored.complete(Unit)
            }
            is Step.Answer -> {
                val end = QueueRules.verdict(step.result)
                if (end == null) {
                    val after = (step.result as? HttpResult.Refused)?.let {
                        if (it.code == 401) UNAUTHORIZED_MS else it.retryAfter?.toMillis()
                    }
                    rules.again(step.call.id, elapsed(), after)
                } else if (rules.done(step.call.id)) {
                    end(step.call, end)
                    disk { store.delete(listOf(step.call.id)) }
                }
            }
            is Step.Cancel -> giveUp(rules.cancel(step.key), Delivery.Expired)
            is Step.Ask -> step.answer.complete(rules.contains(step.key))
            is Step.Clear -> {
                giveUp(rules.clear(), Delivery.Expired)
                step.done.complete(Unit)
            }
            Step.Free -> rules.retryNow()
            Step.Look -> Unit
        }
    }

    private suspend fun forward() {
        giveUp(rules.expire(serverNow()), Delivery.Expired)
        fly()
        busy.value = rules.hasUrgent || rules.hasFlying
        listener.onWaiting(rules.nextAt(online()), rules.hasUrgent, rules.hasTrouble)
    }

    private fun fly() {
        for (call in rules.take(elapsed(), online())) {
            scope.launch {
                var why = ""
                val result = guarded({ why = it.javaClass.simpleName }) { send(call) } ?: HttpResult.Unreachable(why)
                steps.trySend(Step.Answer(call, result))
            }
        }
    }

    private suspend fun giveUp(calls: List<OutCall>, delivery: Delivery) {
        if (calls.isEmpty()) return
        calls.forEach { end(it, delivery) }
        disk { store.delete(calls.map(OutCall::id)) }
    }

    private fun end(call: OutCall, delivery: Delivery) {
        tickets.remove(call.id)?.end?.complete(delivery)
        finished.tryEmit(QueueResult(call.path, call.key, delivery))
        _ends.tryEmit(End(call, delivery))
    }

    private suspend fun <T> disk(block: suspend () -> T): T? = guarded(listener::onStoreError) { block() }

    private companion object {
        const val DEFAULT_LIFE_MS = 24 * 3600_000L
        const val UNAUTHORIZED_MS = 60_000L
    }
}
