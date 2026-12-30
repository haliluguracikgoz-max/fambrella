package online.fambrella.core.internal

import java.time.Duration
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.Delivery
import online.fambrella.core.HttpResult
import online.fambrella.core.internal.net.Http
import online.fambrella.core.internal.queue.OutCall
import online.fambrella.core.internal.queue.QueueRules

class QueueRulesTest {
    private val rules = QueueRules { 0.0 }

    private fun call(id: Long, key: String = "k$id", urgent: Boolean = false, expiresAt: Long = 1_000_000) =
        OutCall(id, key, "/device/x", JsonObject(emptyMap()), urgent, 0, expiresAt)

    private fun add(vararg calls: OutCall) = calls.forEach { rules.add(it, replace = false) }

    private fun take(now: Long = 0, online: Boolean = true) = rules.take(now, online).map(OutCall::id)

    @Test
    fun `calls with the same key go one after the other`() {
        add(call(1, "a"), call(2, "a"), call(3, "b"))
        assertEquals(listOf(1L, 3L), take())
        assertEquals(emptyList(), take())
        rules.done(1)
        assertEquals(listOf(2L), take())
    }

    @Test
    fun `a call that fails keeps its place before the next one of its key`() {
        add(call(1, "a"), call(2, "a"))
        take()
        rules.again(1, now = 0)
        assertEquals(emptyList(), take(now = 1_999))
        assertEquals(listOf(1L), take(now = 2_000))
    }

    @Test
    fun `ordinary calls can never block an emergency`() {
        add(*Array(20) { call(it + 1L) })
        assertEquals(3, take().size)
        add(call(100, "sos", urgent = true))
        assertEquals(listOf(100L), take())
    }

    @Test
    fun `without a network only what is urgent tries`() {
        add(call(1), call(2, urgent = true))
        assertEquals(listOf(2L), take(online = false))
        assertNull(rules.nextAt(online = false))
        assertEquals(listOf(1L), take(online = true))
    }

    @Test
    fun `urgent calls are tried again within seconds, others with patience`() {
        fun waits(urgent: Boolean): List<Long> {
            val rules = QueueRules { 0.0 }
            rules.add(call(1, urgent = urgent), replace = false)
            var now = 0L
            return List(12) {
                rules.take(now, online = true)
                rules.again(1, now)
                (rules.nextAt(online = true)!! - now).also { wait -> now += wait } / 1000
            }
        }
        assertEquals(listOf(1L, 2, 3, 5, 5, 10, 10, 15, 30, 30, 30, 30), waits(urgent = true))
        assertEquals(listOf(2L, 5, 15, 30, 60, 120, 300, 600, 900, 900, 900, 900), waits(urgent = false))
    }

    @Test
    fun `the server decides when it asks for more time, and a free way ends all waiting`() {
        add(call(1, urgent = true))
        take()
        rules.again(1, now = 0, afterMs = 60_000)
        assertEquals(60_000, rules.nextAt(online = true))
        rules.retryNow()
        assertEquals(listOf(1L), take(now = 1))
    }

    @Test
    fun `a newer call can take the place of those that were not sent yet`() {
        add(call(1, "a"), call(2, "a"), call(3, "a"))
        assertEquals(listOf(1L), take())
        assertEquals(listOf(2L, 3L), rules.add(call(4, "a"), replace = true).map(OutCall::id))
        rules.done(1)
        assertEquals(listOf(4L), take())
    }

    @Test
    fun `what is too late is given up, but not while it is on its way`() {
        add(call(1, expiresAt = 10), call(2, expiresAt = 10), call(3, expiresAt = 20))
        rules.take(0, online = true)
        assertEquals(emptyList(), rules.expire(15))
        rules.again(1, 15)
        assertEquals(listOf(1L), rules.expire(15).map(OutCall::id))
        assertTrue(rules.done(2))
        assertFalse(rules.done(2))
    }

    @Test
    fun `a flood costs the oldest ordinary calls and no urgent one`() {
        add(call(1, urgent = true))
        val lost = (2L..(QueueRules.LIMIT + 5L)).flatMap { rules.add(call(it), replace = false) }
        assertEquals(QueueRules.LIMIT, rules.size)
        assertEquals(listOf(2L, 3, 4, 5, 6), lost.map(OutCall::id))
    }

    @Test
    fun `only the server itself can end a call`() {
        fun verdict(status: Int, body: String) = QueueRules.verdict(Http.answer(status, body))
        val error = """{"error":{"code":"gone","message":"Artık geçerli değil"}}"""
        assertIs<Delivery.Delivered>(verdict(204, ""))
        assertEquals(Delivery.Refused(410, "gone", "Artık geçerli değil"), verdict(410, error))
        // The host answers like this while the server starts.
        assertNull(verdict(404, "<html>not found</html>"))
        assertNull(verdict(502, ""))
        assertNull(verdict(500, error))
        // The server closes itself like this after a backup was put back. An SOS then has to go on by SMS.
        assertNull(verdict(503, error))
        assertNull(verdict(429, error))
        assertNull(verdict(401, error))
        assertNull(QueueRules.verdict(HttpResult.Unreachable("timeout")))
    }

    @Test
    fun `an answer brings its own waiting time, within reason`() {
        val body = """{"error":{"code":"rate","message":"Yavaş","details":{"retryAfterSec":7}}}"""
        assertEquals(Duration.ofSeconds(7), (Http.answer(429, body) as HttpResult.Refused).retryAfter)
        val tooLong = """{"error":{"code":"rate","message":"Yavaş","details":{"retryAfterSec":999999}}}"""
        assertEquals(Duration.ofHours(1), (Http.answer(429, tooLong) as HttpResult.Refused).retryAfter)
    }
}
