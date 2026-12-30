package online.fambrella.core.internal

import java.time.Duration
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.take
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.Delivery
import online.fambrella.core.HttpResult
import online.fambrella.core.internal.queue.OutCall
import online.fambrella.core.internal.queue.Outbox
import online.fambrella.core.internal.queue.OutboxStore
import online.fambrella.core.internal.queue.QueueRules

@OptIn(ExperimentalCoroutinesApi::class)
class OutboxTest {
    /** A disk that outlives the process. */
    private class Disk : OutboxStore {
        val rows = sortedMapOf<Long, OutCall>()
        var broken = false
        var slowMs = 0L

        override suspend fun load() = rows.values.toList()
        override suspend fun insert(call: OutCall) {
            delay(slowMs)
            if (broken) error("disk full")
            rows[call.id] = call
        }

        override suspend fun delete(ids: List<Long>) {
            ids.forEach(rows::remove)
        }
    }

    private val ok = HttpResult.Ok(204, null)
    private val away = HttpResult.Unreachable("no network")
    private val sent = mutableListOf<Pair<String, Long>>()
    private var online = true

    private fun TestScope.outbox(disk: Disk, answer: suspend (OutCall) -> HttpResult) = Outbox(
        disk, backgroundScope, serverNow = { START + currentTime }, elapsed = { currentTime }, online = { online },
        send = { call ->
            sent += "${call.path}${call.body["n"] ?: ""}" to currentTime
            answer(call)
        },
        listener = object : Outbox.Listener {
            override fun onWaiting(nextAt: Long?, urgent: Boolean, trouble: Boolean) = Unit
            override fun onStoreError(e: Throwable) = Unit
        },
        rules = QueueRules { 0.0 },
    )

    private fun body(n: Int) = buildJsonObject { put("n", n) }

    @Test
    fun `what was not sent goes out after a restart, in the same order`() = runTest {
        val disk = Disk()
        val before = outbox(disk) { away }.apply { start() }
        repeat(3) { before.enqueue("/device/a", body(it), key = "a").stored() }
        assertEquals(3, disk.rows.size)
        sent.clear()
        // The first process is dead from here on.
        val survived = Disk().apply { rows.putAll(disk.rows) }

        val after = outbox(survived) { ok }
        val ends = async { after.results.take(4).toList() }
        runCurrent()
        after.start()
        after.enqueue("/device/a", body(3), key = "a")
        assertEquals(List(4) { Delivery.Delivered(null) }, ends.await().map { it.delivery })
        assertEquals(listOf("/device/a0", "/device/a1", "/device/a2", "/device/a3"), sent.map { it.first })
        runCurrent()
        assertTrue(survived.rows.isEmpty())
    }

    @Test
    fun `an emergency does not wait for a slow upload`() = runTest {
        val never = CompletableDeferred<HttpResult>()
        val box = outbox(Disk()) { if (it.urgent) ok else never.await() }.apply { start() }
        repeat(10) { box.enqueue("/device/locations", body(it), key = "l$it") }
        advanceTimeBy(5_000)
        assertEquals(Delivery.Delivered(null), box.enqueue("/device/sos", body(1), urgent = true).await(Duration.ofSeconds(1)))
        assertEquals(5_000, sent.last().second)
    }

    @Test
    fun `an emergency goes out before it is written down`() = runTest {
        val box = outbox(Disk().apply { slowMs = 30_000 }) { ok }.apply { start() }
        box.enqueue("/device/sos", body(1), urgent = true)
        runCurrent()
        assertEquals(listOf("/device/sos1" to 0L), sent)
    }

    @Test
    fun `a broken disk does not keep an SOS from going out`() = runTest {
        val box = outbox(Disk().apply { broken = true }) { ok }.apply { start() }
        assertEquals(Delivery.Delivered(null), box.enqueue("/device/sos", body(1), urgent = true).await(Duration.ofSeconds(1)))
    }

    @Test
    fun `whoever cannot wait gets an honest answer, and it is still delivered later`() = runTest {
        var up = false
        val box = outbox(Disk()) { if (up) ok else away }.apply { start() }
        val ticket = box.enqueue("/device/ok", body(1), urgent = true)
        assertEquals(Delivery.Waiting, ticket.await(Duration.ofSeconds(8)))
        assertTrue(box.isPending("/device/ok"))
        up = true
        box.retryNow()
        runCurrent()
        assertEquals(Delivery.Delivered(null), ticket.await(Duration.ofMillis(1)))
    }

    @Test
    fun `offline calls leave as soon as the network is back`() = runTest {
        online = false
        val box = outbox(Disk()) { ok }.apply { start() }
        box.enqueue("/device/geofence", body(1))
        advanceTimeBy(3_600_000)
        assertTrue(sent.isEmpty())
        online = true
        box.retryNow()
        runCurrent()
        assertEquals(listOf("/device/geofence1" to 3_600_000L), sent)
    }

    @Test
    fun `a call that is too late is given up and says so`() = runTest {
        val box = outbox(Disk()) { away }.apply { start() }
        val ticket = box.enqueue("/device/actions", body(1), expiresAt = Instant.ofEpochMilli(START + 8_000), urgent = true)
        assertEquals(Delivery.Expired, ticket.await(Duration.ofMinutes(1)))
        assertTrue(currentTime in 8_000..12_000, "$currentTime")
        val tries = sent.size
        advanceTimeBy(600_000)
        assertEquals(tries, sent.size)
    }

    @Test
    fun `sign-out forgets everything`() = runTest {
        val disk = Disk()
        val box = outbox(disk) { away }.apply { start() }
        box.enqueue("/device/a", body(1)).stored()
        box.clear()
        runCurrent()
        assertTrue(disk.rows.isEmpty())
        val tries = sent.size
        advanceTimeBy(3_600_000)
        assertEquals(tries, sent.size)
    }

    private companion object {
        const val START = 1_800_000_000_000L
    }
}
