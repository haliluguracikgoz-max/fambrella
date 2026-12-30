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
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.ActivityKind
import online.fambrella.core.Delivery
import online.fambrella.core.DeviceConfig
import online.fambrella.core.HttpResult
import online.fambrella.core.OutboundQueue
import online.fambrella.core.QueueResult
import online.fambrella.core.internal.account.Vitals
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text

@OptIn(ExperimentalCoroutinesApi::class)
class VitalsTest {
    /** Only remembers what it was given. */
    private class Queue : OutboundQueue {
        val calls = mutableListOf<Pair<String, Boolean>>()
        override fun enqueue(
            path: String, body: JsonObject, key: String, expiresAt: Instant?, urgent: Boolean, replace: Boolean,
        ): OutboundQueue.Ticket {
            calls += "$path ${body.text("kind")}" to urgent
            return object : OutboundQueue.Ticket {
                override suspend fun stored() = Unit
                override suspend fun await(timeout: Duration) = Delivery.Waiting
            }
        }

        override suspend fun isPending(key: String) = false
        override fun cancel(key: String) = Unit
        override val results = MutableSharedFlow<QueueResult>()
    }

    private val queue = Queue()
    private var config: DeviceConfig? = DeviceConfig.parse(parseJsonObject("""{"version":1,"inactivity":{"enabled":true}}""")!!)
    private var answer: HttpResult = HttpResult.Ok(200, null)
    private var sent = 0
    private var arrived = 0
    private var newest = Instant.EPOCH

    private fun TestScope.vitals() = Vitals(
        backgroundScope, { currentTime }, null, queue,
        object : Vitals.Host {
            override fun config() = config
            override fun facts() = JsonObject(emptyMap())
            override suspend fun send(facts: JsonObject): HttpResult {
                sent++
                return answer
            }

            override fun onSent() {
                arrived++
            }

            override fun remember(at: Instant) = (at > newest).also { if (it) newest = at }
            override fun note(event: String, detail: String) = Unit
        },
    )

    private fun TestScope.at() = Instant.ofEpochMilli(currentTime + 1)

    @Test
    fun `one sign of life every quarter of an hour, a little early when the moment is good`() = runTest {
        val vitals = vitals()
        vitals.ifDue()
        vitals.ifDue()
        assertEquals(1, sent)
        advanceTimeBy(14 * 60_000)
        vitals.ifDue()
        assertEquals(1, sent)
        vitals.ifDue(toleranceMs = 120_000)
        assertEquals(2, sent)
    }

    @Test
    fun `one that did not arrive does not count`() = runTest {
        val vitals = vitals()
        answer = HttpResult.Unreachable("no network")
        vitals.ifDue()
        assertEquals(0, arrived)
        answer = HttpResult.Ok(200, null)
        vitals.ifDue()
        assertEquals(2, sent)
        assertEquals(1, arrived)
    }

    @Test
    fun `an alarm is only needed when nothing else has sent one`() = runTest {
        val vitals = vitals()
        val quarter = 15 * 60_000L
        assertEquals(quarter, vitals.restMs())
        // The server pings every four minutes.
        repeat(20) {
            vitals.ifDue(toleranceMs = 240_000)
            assertTrue(vitals.restMs() > 240_000 || vitals.restMs() == quarter, "${vitals.restMs()}")
            advanceTimeBy(240_000)
        }
        assertEquals(7, sent)
        // Now nothing is heard any more. When the alarm rings, the next one is planned before this one is sent.
        advanceTimeBy(quarter)
        assertEquals(quarter, vitals.restMs())
    }

    @Test
    fun `several wishes at the same time become one`() = runTest {
        val vitals = vitals()
        repeat(5) { vitals.now("charger") }
        runCurrent()
        assertEquals(1, sent)
        vitals.now("ringer")
        runCurrent()
        assertEquals(2, sent)
    }

    @Test
    fun `what the person does is told every ten minutes at most, and at once when somebody is worried`() = runTest {
        val vitals = vitals()
        vitals.onActivity(ActivityKind.Unlock, at())
        advanceTimeBy(60_000)
        vitals.onActivity(ActivityKind.Motion, at())
        assertEquals(listOf("/device/activity unlock" to false), queue.calls)
        advanceTimeBy(10 * 60_000)
        vitals.onActivity(ActivityKind.App, at())
        assertEquals(2, queue.calls.size)
        config = DeviceConfig.parse(
            parseJsonObject("""{"version":2,"summary":{"question":{"checkinId":"c","fromMemberId":"m","fromName":"Mehmet","askedAt":"2026-12-30T08:00:00Z","okToken":"o","helpToken":"h"}}}""")!!,
        )
        advanceTimeBy(30_000)
        vitals.onActivity(ActivityKind.Unlock, at())
        assertEquals("/device/activity unlock" to true, queue.calls.last())
    }

    @Test
    fun `nobody asked for it, or it is old news`() = runTest {
        val vitals = vitals()
        newest = Instant.ofEpochMilli(5_000)
        vitals.onActivity(ActivityKind.Unlock, Instant.ofEpochMilli(4_000))
        config = DeviceConfig.parse(parseJsonObject("""{"version":3}""")!!)
        vitals.onActivity(ActivityKind.Unlock, Instant.ofEpochMilli(9_000))
        config = null
        vitals.onActivity(ActivityKind.Unlock, Instant.ofEpochMilli(19_000))
        assertTrue(queue.calls.isEmpty())
        assertEquals(19_000, newest.toEpochMilli())
    }
}
