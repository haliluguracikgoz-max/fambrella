package online.fambrella.core.internal

import java.time.Instant
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.coroutines.CoroutineContext
import kotlin.coroutines.EmptyCoroutineContext
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.Envelope
import online.fambrella.core.EnvelopeHandler
import online.fambrella.core.ReceiptState
import online.fambrella.core.internal.inbox.Inbox
import online.fambrella.core.internal.inbox.InboxRules
import online.fambrella.core.internal.inbox.InboxStore
import online.fambrella.core.parseJsonObject

@OptIn(ExperimentalCoroutinesApi::class)
class InboxTest {
    /** A disk that outlives the process. */
    private class Disk : InboxStore {
        val bodies = LinkedHashMap<String, JsonObject?>()
        val tries = HashMap<String, Int>()
        val first = HashMap<String, Boolean>()
        var broken = false

        override suspend fun remember(id: String, body: JsonObject, nowMs: Long, first: Boolean): Boolean {
            if (broken) error("disk full")
            this.first[id] = first
            if (id in bodies) return false
            bodies[id] = body
            return true
        }

        override suspend fun handled(id: String) {
            if (id in bodies) bodies[id] = null
        }

        override suspend fun unfinished(maxTries: Int): List<JsonObject> = bodies.entries.mapNotNull { (id, body) ->
            body ?: return@mapNotNull null
            val n = tries.merge(id, 1, Int::plus)!!
            body.takeIf { n <= maxTries }
        }
    }

    private val confirmed = mutableListOf<String>()
    private val reports = mutableListOf<Pair<String, ReceiptState>>()
    private val shown = mutableListOf<String>()
    private val notes = mutableListOf<String>()
    private var showing: suspend (Envelope) -> ReceiptState = { ReceiptState.Shown }

    private fun TestScope.inbox(disk: Disk = Disk(), scope: CoroutineScope = backgroundScope, ordinary: CoroutineContext = EmptyCoroutineContext) = Inbox(
        disk, scope, null, { START + currentTime },
        object : Inbox.Host {
            override fun confirm(ids: List<String>) {
                confirmed += ids
            }

            override fun report(id: String, state: ReceiptState) {
                reports += id to state
            }

            override suspend fun handleOwn(envelope: Envelope) = envelope.type == "config.changed"
            override suspend fun show(envelope: Envelope): ReceiptState = showing(envelope).also { shown += envelope.id }
            override fun note(event: String, detail: String) {
                notes += "$event: $detail"
            }
        },
        ordinary,
    ).also { it.onPluginsReady() }

    private fun envelope(id: String, type: String = "chat.message", more: String = "", data: String = "{}", notify: Boolean = true, sound: String = "default") =
        parseJsonObject(
            """{"id":"$id","type":"$type","data":$data${if (notify) ""","notify":{"title":"Can","body":"Merhaba","sound":"$sound"}""" else ""}${if (more.isEmpty()) "" else ",$more"}}""",
        )!!

    @Test
    fun `an envelope is written down, confirmed, shown and reported once`() = runTest {
        val disk = Disk()
        val inbox = inbox(disk).apply { resume() }
        inbox.receive(listOf(envelope("a")))
        runCurrent()
        inbox.receive(listOf(envelope("a")))
        runCurrent()
        // Confirmed both times, because the server asks until it hears it, but shown once.
        assertEquals(listOf("a", "a"), confirmed)
        assertEquals(listOf("a"), shown)
        assertEquals(listOf("a" to ReceiptState.Shown), reports)
        assertEquals(mapOf<String, JsonObject?>("a" to null), disk.bodies)
    }

    @Test
    fun `an emergency gets through while everything else holds its threads`() = runTest {
        val hold = CountDownLatch(1)
        val rang = CountDownLatch(1)
        showing = {
            if (it.type == "sos.start") rang.countDown() else hold.await(20, TimeUnit.SECONDS)
            ReceiptState.Shown
        }
        val inbox = inbox(scope = CoroutineScope(backgroundScope.coroutineContext + Dispatchers.IO.limitedParallelism(1)), ordinary = Dispatchers.Default)
        inbox.resume()
        inbox.receive((1..200).map { envelope("m$it", data = """{"checkinId":"$it"}""") })
        inbox.receive(listOf(envelope("sos", type = "sos.start", more = """"priority":"critical"""")))
        assertTrue(rang.await(10, TimeUnit.SECONDS))
        hold.countDown()
    }

    @Test
    fun `only news is over once its page is open, and the notification one tries is none`() {
        fun isNews(type: String, more: String = "", data: String = "{}") =
            InboxRules.isNews(Envelope.parse(envelope("a", type, more, data))!!)
        assertTrue(isNews("chat.message"))
        assertTrue(isNews("safety.battery"))
        // Asked for on the page it leads to: it would never be seen.
        assertFalse(isNews("safety.test"))
        assertFalse(isNews("siren.start", more = """"priority":"critical""""))
        assertFalse(isNews("reminder.dose", data = """{"id":"reminder:1"}"""))
    }

    @Test
    fun `what is quiet stays on the phone, because a watch without our app would vibrate and light up`() {
        fun stays(more: String = "", data: String = "{}", sound: String = "default") = InboxRules.staysOnPhone(
            Envelope.parse(envelope("a", data = data, more = more, sound = sound))!!,
        )
        val critical = """"priority":"critical""""
        assertTrue(stays(critical, data = """{"quiet":true}"""))
        assertTrue(stays(critical, data = """{"quiet":true}""", sound = "urgent"))
        assertTrue(stays(sound = "none"))
        assertFalse(stays())
        assertFalse(stays(critical, data = """{"quiet":false}"""))
        // It rings, whatever the server says about the sound: then the wrist may do so too.
        assertFalse(stays(critical, sound = "none"))
    }

    @Test
    fun `an emergency is written down first`() = runTest {
        val disk = Disk()
        val inbox = inbox(disk)
        inbox.resume()
        inbox.receive(listOf(envelope("m"), envelope("sos", type = "sos.start", more = """"priority":"critical"""")))
        runCurrent()
        assertEquals(mapOf("m" to false, "sos" to true), disk.first)
    }

    @Test
    fun `after a restart a repetition is still recognised`() = runTest {
        val disk = Disk()
        inbox(disk).apply { resume() }.receive(listOf(envelope("a")))
        runCurrent()
        inbox(disk).apply { resume() }.receive(listOf(envelope("a")))
        runCurrent()
        assertEquals(listOf("a"), shown)
    }

    @Test
    fun `what the process died over is shown after the restart, but not for ever`() = runTest {
        val disk = Disk()
        showing = { awaitCancellation() }
        inbox(disk).apply { resume() }.receive(listOf(envelope("a")))
        runCurrent()
        assertEquals(listOf("a"), confirmed)
        assertTrue(shown.isEmpty())
        repeat(4) {
            inbox(disk).resume()
            runCurrent()
        }
        showing = { ReceiptState.Shown }
        inbox(disk).resume()
        runCurrent()
        // Whatever ends the app every time must not end it for ever.
        assertTrue(shown.isEmpty())
        disk.tries["a"] = 0
        inbox(disk).resume()
        runCurrent()
        assertEquals(listOf("a"), shown)
    }

    @Test
    fun `new envelopes wait for those from before the restart, but not for long`() = runTest {
        val disk = Disk().apply { bodies["old"] = envelope("old", data = """{"sirenId":"s"}""") }
        val inbox = inbox(disk)
        inbox.receive(listOf(envelope("new", data = """{"sirenId":"s"}""")))
        runCurrent()
        assertTrue(shown.isEmpty())
        inbox.resume()
        runCurrent()
        assertEquals(listOf("old", "new"), shown)

        inbox().receive(listOf(envelope("late")))
        advanceTimeBy(2_000)
        assertEquals("late", shown.last())
    }

    @Test
    fun `stop never overtakes start, and others do not wait for them`() = runTest {
        val door = CompletableDeferred<Unit>()
        showing = {
            if (it.id == "start") door.await()
            ReceiptState.Shown
        }
        val inbox = inbox().apply { resume() }
        inbox.receive(listOf(envelope("start", "siren.start", data = """{"sirenId":"s"}""")))
        inbox.receive(listOf(envelope("stop", "siren.stop", data = """{"sirenId":"s"}""")))
        inbox.receive(listOf(envelope("chat")))
        runCurrent()
        assertEquals(listOf("chat"), shown)
        door.complete(Unit)
        runCurrent()
        assertEquals(listOf("chat", "start", "stop"), shown)
    }

    @Test
    fun `a handler takes over, and when it fails the notification is shown after all`() = runTest {
        val inbox = inbox().apply { resume() }
        val taken = mutableListOf<String>()
        inbox.handle(setOf("siren.start")) { e ->
            taken += e.id
            when (e.id) {
                "throws" -> error("bug")
                "hangs" -> awaitCancellation()
                else -> e.id == "good"
            }
        }
        inbox.receive(listOf("good", "refuses", "throws", "hangs").map { envelope(it, "siren.start") })
        advanceTimeBy(9_000)
        assertEquals(listOf("refuses", "throws"), shown)
        advanceTimeBy(2_000)
        assertEquals(listOf("refuses", "throws", "hangs"), shown)
        assertEquals(4, taken.size)
    }

    @Test
    fun `unknown critical envelopes go to the critical handler, others do not`() = runTest {
        val inbox = inbox().apply { resume() }
        val taken = mutableListOf<String>()
        inbox.critical = EnvelopeHandler { e ->
            taken += e.id
            true
        }
        inbox.receive(listOf(envelope("x", "never.heard.of", """"priority":"critical""""), envelope("y", "never.heard.of")))
        runCurrent()
        assertEquals(listOf("x"), taken)
        assertEquals(listOf("y"), shown)
    }

    @Test
    fun `an alarm nobody hears is reported after three seconds`() = runTest {
        val inbox = inbox().apply { resume() }
        inbox.critical = EnvelopeHandler { true }
        inbox.receive(listOf(envelope("a", "sos.start", """"priority":"critical"""")))
        advanceTimeBy(2_900)
        assertEquals(listOf("a" to ReceiptState.Shown), reports)
        advanceTimeBy(200)
        assertEquals(listOf("a" to ReceiptState.Shown, "a" to ReceiptState.Failed), reports)
    }

    @Test
    fun `an alarm that rings is not reported as silent`() = runTest {
        val inbox = inbox().apply { resume() }
        inbox.critical = EnvelopeHandler { e ->
            launch {
                delay(1_000)
                inbox.onReceipt(e.id, ReceiptState.Ringing)
            }
            true
        }
        inbox.receive(listOf(envelope("a", "sos.start", """"priority":"critical"""")))
        advanceTimeBy(60_000)
        assertEquals(listOf("a" to ReceiptState.Shown), reports)
    }

    @Test
    fun `a quiet alarm does not have to ring`() = runTest {
        val inbox = inbox().apply { resume() }
        inbox.critical = EnvelopeHandler { true }
        inbox.receive(listOf(envelope("a", "sos.start", """"priority":"critical"""", data = """{"sosId":"1","quiet":true}""")))
        advanceTimeBy(60_000)
        assertEquals(listOf("a" to ReceiptState.Shown), reports)
    }

    @Test
    fun `what is too late is confirmed and not shown, except when it ends something`() = runTest {
        val inbox = inbox().apply { resume() }
        val past = """"expiresAt":"${Instant.ofEpochMilli(START - 1)}""""
        inbox.receive(listOf(envelope("a", "siren.start", past), envelope("b", "siren.stop", past)))
        runCurrent()
        assertEquals(setOf("a", "b"), confirmed.toSet())
        assertEquals(listOf("b"), shown)
    }

    @Test
    fun `nonsense is confirmed so that the server stops sending it`() = runTest {
        val inbox = inbox().apply { resume() }
        inbox.receive(listOf(parseJsonObject("""{"id":"a"}""")!!, parseJsonObject("""{"type":"x"}""")!!, envelope("b")))
        runCurrent()
        assertEquals(listOf("a", "b"), confirmed)
        assertEquals(listOf("b"), shown)
    }

    @Test
    fun `a broken disk does not swallow an emergency`() = runTest {
        val inbox = inbox(Disk().apply { broken = true }).apply { resume() }
        inbox.receive(listOf(envelope("a")))
        runCurrent()
        assertEquals(listOf("a"), shown)
        assertEquals(listOf("a"), confirmed)
    }

    @Test
    fun `a reminder of this phone goes the same way without the server`() = runTest {
        val inbox = inbox().apply { resume() }
        val e = Envelope.parse(envelope("reminder:1", "reminder.dose"))!!
        inbox.receiveLocal(e)
        inbox.receiveLocal(e)
        runCurrent()
        assertEquals(listOf("reminder:1"), shown)
        assertTrue(confirmed.isEmpty() && reports.isEmpty())
    }

    @Test
    fun `the core's own types never reach the screen`() = runTest {
        val inbox = inbox().apply { resume() }
        inbox.receive(listOf(envelope("a", "config.changed", notify = false)))
        runCurrent()
        assertTrue(shown.isEmpty() && reports.isEmpty())
        assertEquals(listOf("a"), confirmed)
    }

    private companion object {
        const val START = 1_800_000_000_000L
    }
}
