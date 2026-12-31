package online.fambrella.alert.board

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import online.fambrella.alert.Moment
import online.fambrella.alert.board.Alert.Reply
import online.fambrella.core.Envelope
import online.fambrella.core.ReceiptState
import online.fambrella.core.parseJsonObject

/** A phone that is called, as far as the alerts notice it. */
@OptIn(ExperimentalCoroutinesApi::class)
class AlertsTest {
    private class World(private val test: TestScope, val scope: CoroutineScope) : AlertWorld {
        lateinit var alerts: Alerts
        var boot = 1L
        var disk: String? = null
        override var hushed = false
        var heard = true
        var allowed = true
        var reply: Reply? = Reply.Delivered
        var replyMs = 300L

        /** What happened, with the second in which it did. */
        val diary = mutableListOf<String>()
        var ringing: String? = null

        /** What lies there, by tag. */
        val notifications = mutableMapOf<String, String>()
        val receipts = mutableListOf<String>()

        fun note(what: String) {
            diary += "${test.testScheduler.currentTime / 1000}s $what"
        }

        override fun now() = test.testScheduler.currentTime.let { Moment(boot, it, 1_798_000_000_000 + it) }
        override suspend fun load() = disk?.let(::parseJsonObject)
        override suspend fun save(board: JsonObject) {
            disk = board.toString()
        }

        override fun ring(alert: Alert?) {
            if (alert?.key == ringing) return
            ringing = alert?.key
            note(if (alert == null) "still" else "rings ${alert.key}")
        }

        override suspend fun isHeard(): Boolean {
            delay(200)
            return heard
        }

        override suspend fun awaitHeard() {
            while (!heard) delay(200)
        }

        override suspend fun show(alert: Alert, call: Boolean, current: () -> Boolean): Boolean {
            delay(50)
            if (!current()) return true
            if (!allowed) return false
            notifications[alert.tag] = listOfNotNull(alert.phase.name, alert.answer?.reply?.toString(), if (call) "call" else null).joinToString(" ")
            return true
        }

        override fun hide(alert: Alert) {
            notifications -= alert.tag
        }

        override fun receipt(envelopeId: String, state: ReceiptState) {
            receipts += "$envelopeId ${state.id}"
        }

        override suspend fun send(alert: Alert, id: String, token: String): Reply {
            delay(replyMs)
            note("sent $id $token")
            return reply ?: throw IllegalStateException()
        }

        override fun notice(token: String) = note("seen $token")
        override fun crashed() = note("crashed")
    }

    private val processes = mutableListOf<CoroutineScope>()

    private fun story(tell: suspend TestScope.(World) -> Unit) = runTest(timeout = 30.seconds) {
        try {
            tell(start(World(this, process())))
        } finally {
            processes.forEach { it.cancel() }
        }
    }

    private fun TestScope.process() =
        CoroutineScope(StandardTestDispatcher(testScheduler) + SupervisorJob()).also { processes += it }

    private fun TestScope.start(world: World): World {
        world.alerts = Alerts(world, world.scope)
        world.scope.launch { world.alerts.run() }
        runCurrent()
        return world
    }

    /** The process dies and Android starts it again. */
    private fun TestScope.restart(world: World, reboot: Boolean = false): World {
        world.scope.cancel()
        return start(World(this, process()).also {
            it.disk = world.disk
            it.boot = world.boot + if (reboot) 1 else 0
            if (!reboot) it.notifications += world.notifications
        })
    }

    private fun TestScope.pass(seconds: Int) {
        advanceTimeBy(seconds * 1000L)
        runCurrent()
    }

    private fun envelope(type: String, data: String, id: String = type, tag: String = "t-$type", from: String = "m-ayse") = Envelope.parse(
        """{"v":1,"id":"$id","type":"$type","priority":"critical","memberId":"$from","notify":{"channel":"sos","title":"Başlık","body":"","tag":"$tag"},"data":$data}""",
    )!!

    private fun call(id: String, from: String) =
        envelope("siren.start", """{"sirenId":"$id","ringSec":60,"answerToken":"a"}""", id, "siren:$id", from)

    private val siren = envelope("siren.start", """{"sirenId":"s","ringSec":60,"answerToken":"a"}""")
    private val sos = envelope("sos.start", """{"sosId":"o","kind":"sos","comingToken":"c","seenToken":"n"}""")

    private fun TestScope.arrives(world: World, envelope: Envelope): Boolean {
        val told = world.scope.async { world.alerts.arrived(envelope) }
        pass(1)
        return told.getCompleted()
    }

    @Test fun `it rings, fills the screen and says so, and lies there when nobody has answered`() = story { w ->
        assertTrue(arrives(w, siren))
        assertEquals(listOf("0s rings siren:s"), w.diary)
        assertEquals("Ringing call", w.notifications["t-siren.start"])
        assertEquals(listOf("siren.start ringing"), w.receipts)
        pass(60)
        assertEquals(listOf("0s rings siren:s", "60s still"), w.diary)
        assertEquals("Quiet", w.notifications["t-siren.start"])
        // Half an hour later it is forgotten here, but nobody has seen it yet.
        pass(3000)
        assertEquals("Quiet", w.notifications["t-siren.start"])
    }

    @Test fun `what nobody has answered calls once more when the person comes back from their own SOS`() = story { w ->
        arrives(w, siren)
        suspend fun again(): String? {
            w.notifications.clear()
            w.alerts.callAgain()
            return w.notifications["t-siren.start"]
        }
        assertEquals("Ringing call", again())
        // It has fallen silent meanwhile, and nobody has said anything.
        pass(60)
        assertEquals("Quiet call", again())
        w.alerts.answer("siren:s", Alert.HERE, "a")
        assertNull(again())
        pass(30)
        // One without a sound was never heard, so it must not be forgotten.
        arrives(w, envelope("sos.start", """{"sosId":"q","kind":"silent","quiet":true}"""))
        w.notifications.clear()
        w.alerts.callAgain()
        assertEquals("Quiet call", w.notifications["t-sos.start"])
        w.alerts.closed("sos:q")
        w.notifications.clear()
        w.alerts.callAgain()
        assertTrue(w.notifications.isEmpty())
    }

    @Test fun `next to the danger it only lies there, round after round`() = story { w ->
        fun round(id: Int) = Envelope.parse(
            """{"v":1,"id":"q$id","type":"sos.start","priority":"critical","notify":{"channel":"sos","title":"t","tag":"sos"},"data":{"sosId":"q","quiet":true,"neutral":{"title":"Fambrella","body":"Yeni bir mesajın var"}}}""",
        )!!
        for (id in 1..3) {
            w.notifications.clear()
            assertTrue(arrives(w, round(id)))
            assertEquals("Quiet", w.notifications["sos"])
            pass(60)
        }
        assertEquals(emptyList(), w.diary)
        assertEquals(emptyList(), w.receipts)
        assertNull(w.ringing)
    }

    @Test fun `when it cannot be heard the server hears that, and the card comes anyway`() = story { w ->
        w.heard = false
        assertTrue(arrives(w, siren))
        assertEquals(listOf("siren.start failed"), w.receipts)
        w.allowed = false
        // Nothing to hear and nothing to see: the core shows what it can.
        assertFalse(arrives(w, sos))
    }

    @Test fun `a slow phone says so when it is heard after all`() = story { w ->
        w.heard = false
        arrives(w, siren)
        pass(5)
        w.heard = true
        pass(1)
        assertEquals(listOf("siren.start failed", "siren.start ringing"), w.receipts)
        pass(20)
        assertEquals(2, w.receipts.size)
    }

    @Test fun `what was answered or has fallen silent meanwhile is not said to ring any more`() = story { w ->
        w.heard = false
        arrives(w, siren)
        w.scope.launch { w.alerts.answer("siren:s", Alert.HERE, "a") }
        pass(1)
        w.heard = true
        pass(5)
        assertEquals(listOf("siren.start failed", "siren.start answered"), w.receipts)
        w.heard = false
        arrives(w, sos)
        pass(90)
        w.heard = true
        pass(5)
        assertEquals("sos.start failed", w.receipts.last())
    }

    @Test fun `the answer stops the sound at once, and card and notification say what became of it`() = story { w ->
        arrives(w, siren)
        w.replyMs = 2000
        w.scope.launch { w.alerts.answer("siren:s", Alert.HERE, "a") }
        pass(1)
        assertNull(w.ringing)
        assertEquals("Answered Sending", w.notifications["t-siren.start"])
        assertEquals("siren.start answered", w.receipts.last())
        pass(2)
        assertEquals("Answered Delivered", w.notifications["t-siren.start"])
        pass(21)
        assertTrue(w.notifications.isEmpty())
        assertNull(w.alerts.board.value.top)
        // The next round has crossed the answer.
        arrives(w, envelope("siren.start", """{"sirenId":"s"}""", id = "second"))
        assertNull(w.ringing)
        assertEquals("second answered", w.receipts.last())
    }

    @Test fun `without a connection the answer waits, and nobody claims that it has arrived`() = story { w ->
        arrives(w, sos)
        w.replyMs = 120_000
        w.scope.launch { w.alerts.answer("sos:o", Alert.COMING, "c") }
        pass(9)
        assertEquals("Answered Waiting", w.notifications["t-sos.start"])
        pass(120)
        assertEquals("Answered Delivered", w.notifications["t-sos.start"])
        // It stays for the map until it is over.
        pass(3000)
        assertEquals("Answered Delivered", w.notifications["t-sos.start"])
        w.alerts.over("sos:o")
        assertTrue(w.notifications.isEmpty())
    }

    @Test fun `pressing twice is one answer`() = story { w ->
        arrives(w, siren)
        repeat(2) { w.scope.launch { w.alerts.answer("siren:s", Alert.HERE, "a") } }
        pass(1)
        assertEquals(1, w.diary.count { "sent" in it })
    }

    @Test fun `what is over takes nothing back that has replaced it`() = story { w ->
        w.scope.launch { w.alerts.arrived(sos) }
        runCurrent()
        // The end comes while the notification is still being made.
        w.alerts.over("sos:o")
        w.notifications["t-sos.start"] = "Zeynep güvende"
        pass(5)
        assertEquals("Zeynep güvende", w.notifications["t-sos.start"])
        assertNull(w.ringing)
        // And one that comes after its own end stays away.
        arrives(w, sos)
        assertNull(w.ringing)
    }

    @Test fun `whoever turns the sound off has seen it, and is still asked`() = story { w ->
        arrives(w, sos)
        w.alerts.silenceAll()
        w.alerts.closed("sos:o")
        pass(1)
        assertNull(w.ringing)
        assertEquals("Quiet", w.notifications["t-sos.start"])
        assertEquals(1, w.diary.count { "seen n" in it })
        assertNull(w.alerts.board.value.top)
    }

    @Test fun `a new call of the same person takes the place of the old one`() = story { w ->
        arrives(w, call("s1", "m-ayse"))
        arrives(w, call("s2", "m-mehmet"))
        pass(90)
        arrives(w, call("s3", "m-ayse"))
        assertEquals(setOf("siren:s2", "siren:s3"), w.notifications.keys)
        assertEquals("siren:s3", w.alerts.board.value.top?.key)
        // One that is taken back before it arrives takes nobody's place.
        w.alerts.over("siren:s4")
        arrives(w, call("s4", "m-ayse"))
        assertEquals(setOf("siren:s2", "siren:s3"), w.notifications.keys)
    }

    @Test fun `a new call while the old one still rings neither stops the sound nor closes the card`() = story { w ->
        arrives(w, call("s1", "m-ayse"))
        pass(9)
        arrives(w, call("s2", "m-ayse"))
        assertEquals(listOf("0s rings siren:s1", "10s rings siren:s2"), w.diary)
        assertEquals(setOf("siren:s2"), w.notifications.keys)
    }

    @Test fun `answered on another device it is quiet here, but not a card that was answered here`() = story { w ->
        arrives(w, siren)
        arrives(w, sos)
        w.scope.launch { w.alerts.answer("sos:o", Alert.COMING, "c") }
        pass(1)
        w.alerts.tagOver("t-siren.start")
        w.alerts.tagOver("t-sos.start")
        pass(1)
        assertNull(w.ringing)
        assertEquals("sos:o", w.alerts.board.value.top?.key)
    }

    @Test fun `a silent SOS makes everything disappear, and brings it back quietly`() = story { w ->
        arrives(w, siren)
        w.alerts.startCrash(30, drill = false)
        w.hushed = true
        w.alerts.hush(true)
        pass(1)
        assertNull(w.ringing)
        assertTrue(w.notifications.isEmpty())
        assertTrue(arrives(w, sos))
        assertEquals("sos.start failed", w.receipts.last())
        assertTrue(w.notifications.isEmpty())
        pass(120)
        assertFalse(w.diary.any { "crashed" in it })
        w.hushed = false
        w.alerts.hush(false)
        pass(1)
        assertEquals(mapOf("t-siren.start" to "Quiet", "t-sos.start" to "Quiet"), w.notifications.toMap())
        assertNull(w.ringing)
    }

    @Test fun `nobody answers the countdown after a crash, so help is called`() = story { w ->
        w.alerts.startCrash(30, drill = false)
        pass(10)
        // A second blow, and a thumb on the volume key.
        w.alerts.startCrash(30, drill = false)
        w.alerts.silenceAll()
        w.alerts.closed(Alert.CRASH)
        w.alerts.tagOver(Alert.CRASH)
        pass(20)
        assertEquals("30s crashed", w.diary.last())
        assertTrue(w.notifications.isEmpty())
    }

    @Test fun `all is well after the crash, and a drill tells nobody`() = story { w ->
        w.alerts.startCrash(30, drill = false)
        pass(10)
        w.alerts.endCrash()
        w.alerts.startCrash(30, drill = true)
        pass(10)
        // This one is real.
        w.alerts.startCrash(30, drill = false)
        w.alerts.endCrash()
        w.alerts.startCrash(30, drill = true)
        pass(60)
        assertFalse(w.diary.any { "crashed" in it })
    }

    @Test fun `a process that dies while it rings goes on ringing, and a countdown goes on counting`() = story { w ->
        arrives(w, siren)
        w.alerts.startCrash(30, drill = false)
        pass(10)
        val again = restart(w)
        pass(1)
        assertEquals(Alert.CRASH, again.ringing)
        assertEquals("Ringing call", again.notifications["t-siren.start"])
        pass(20)
        assertTrue(again.diary.any { "crashed" in it })
        assertEquals("siren:s", again.ringing)
    }

    @Test fun `after a restart of the phone everything that nobody has seen lies there again`() = story { w ->
        arrives(w, sos)
        pass(120)
        assertEquals("Quiet", restart(w, reboot = true).also { pass(1) }.notifications["t-sos.start"])
        // Without a restart of the phone it is Android that keeps them, also what was wiped away.
        w.notifications.clear()
        assertNull(restart(w).also { pass(1) }.notifications["t-sos.start"])
    }

    @Test fun `an answer that fails without a word waits`() = story { w ->
        arrives(w, siren)
        w.reply = null
        w.scope.launch { w.alerts.answer("siren:s", Alert.HERE, "a") }
        pass(1)
        assertEquals("Answered Waiting", w.notifications["t-siren.start"])
        assertNotNull(w.alerts.board.value.top)
    }

    @Test fun `after signing out nothing is left`() = story { w ->
        arrives(w, sos)
        w.alerts.clear()
        assertTrue(w.notifications.isEmpty())
        assertNull(w.ringing)
        assertNull(restart(w).alerts.board.value.top)
    }
}
