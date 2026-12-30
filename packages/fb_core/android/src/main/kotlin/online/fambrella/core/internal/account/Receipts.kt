package online.fambrella.core.internal.account

import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import online.fambrella.core.OutboundQueue
import online.fambrella.core.ReceiptState
import online.fambrella.core.toIso

/** Tells the server what became of its envelopes. */
internal class Receipts(
    private val scope: CoroutineScope,
    private val queue: OutboundQueue,
    private val now: () -> Instant,
    /** The protection is stopped, and only what is urgent goes out. Then an envelope is only here because it was asked for. */
    private val stopped: () -> Boolean,
    /** Says "delivered" over the link. False when it does not stand. */
    private val overLink: (ids: List<String>) -> Boolean,
) {
    private class Item(val id: String, val state: ReceiptState, val at: Instant)

    private val waiting = ArrayList<Item>()
    private var flush: Job? = null

    /** These have arrived. The server waits for this and would send them again. */
    fun confirm(ids: List<String>) {
        if (!overLink(ids)) send(ids.map { Item(it, ReceiptState.Delivered, now()) })
    }

    /** Something has become of one. Several within a moment travel together, unless somebody waits for it. */
    fun report(id: String, state: ReceiptState) = synchronized(waiting) {
        waiting += Item(id, state, now())
        flush?.cancel()
        flush = scope.launch {
            if (state !in soughtAfter) delay(TOGETHER_MS)
            flush()
        }
    }

    private fun flush() {
        val items = synchronized(waiting) { waiting.toList().also { waiting.clear() } }
        if (items.isNotEmpty()) send(items)
    }

    private fun send(items: List<Item>) {
        val body = buildJsonObject {
            putJsonArray("items") {
                for (item in items) addJsonObject {
                    put("id", item.id)
                    put("state", item.state.id)
                    put("at", item.at.toIso())
                }
            }
        }
        // Urgent and ordinary ones do not wait for each other.
        val urgent = stopped() || items.any { it.state in soughtAfter }
        queue.enqueue("/device/receipts", body, key = if (urgent) "receipts!" else "receipts", urgent = urgent)
    }

    private companion object {
        const val TOGETHER_MS = 250L

        /** Somebody in need looks at the screen and wants to know. */
        val soughtAfter = setOf(ReceiptState.Ringing, ReceiptState.Failed, ReceiptState.Answered)
    }
}
