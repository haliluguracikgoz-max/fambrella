package online.fambrella.core.internal

import java.time.Duration
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.Delivery
import online.fambrella.core.OutboundQueue
import online.fambrella.core.QueueResult
import online.fambrella.core.ReceiptState
import online.fambrella.core.internal.account.Receipts
import online.fambrella.core.objects
import online.fambrella.core.text

/** An [OutboundQueue] that only remembers what it was given. */
internal class FakeQueue : OutboundQueue {
    class Call(val path: String, val body: JsonObject, val urgent: Boolean)

    val calls = mutableListOf<Call>()

    override fun enqueue(
        path: String, body: JsonObject, key: String, expiresAt: Instant?, urgent: Boolean, replace: Boolean,
    ): OutboundQueue.Ticket {
        calls += Call(path, body, urgent)
        return object : OutboundQueue.Ticket {
            override suspend fun stored() = Unit
            override suspend fun await(timeout: Duration) = Delivery.Waiting
        }
    }

    override suspend fun isPending(key: String) = false
    override fun cancel(key: String) = Unit
    override val results = MutableSharedFlow<QueueResult>()
}

@OptIn(ExperimentalCoroutinesApi::class)
class ReceiptsTest {
    private val queue = FakeQueue()
    private var connected = false
    private var stopped = false

    private fun TestScope.receipts() = Receipts(backgroundScope, queue, { Instant.EPOCH }, { stopped }) { connected }

    private fun states(call: FakeQueue.Call) = call.body.objects("items").map { "${it.text("id")} ${it.text("state")}" }

    @Test
    fun `an arrival is confirmed over the link, and over HTTP when there is none`() = runTest {
        val receipts = receipts()
        connected = true
        receipts.confirm(listOf("a"))
        assertTrue(queue.calls.isEmpty())
        connected = false
        receipts.confirm(listOf("a", "b"))
        assertEquals(listOf("a delivered", "b delivered"), states(queue.calls.single()))
        assertEquals(false, queue.calls.single().urgent)
    }

    @Test
    fun `what somebody waits for goes at once, the rest together`() = runTest {
        val receipts = receipts()
        receipts.report("a", ReceiptState.Shown)
        receipts.report("b", ReceiptState.Shown)
        runCurrent()
        assertTrue(queue.calls.isEmpty())
        advanceTimeBy(1_000)
        assertEquals(listOf("a shown", "b shown"), states(queue.calls.single()))
        receipts.report("c", ReceiptState.Ringing)
        runCurrent()
        assertTrue(queue.calls.last().urgent)
    }

    @Test
    fun `while the protection is stopped nothing else would go out`() = runTest {
        stopped = true
        receipts().confirm(listOf("a"))
        assertTrue(queue.calls.single().urgent)
    }
}
