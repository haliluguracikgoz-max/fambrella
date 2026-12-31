package online.fambrella.wear

import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import online.fambrella.core.Envelope
import online.fambrella.core.FbCoreApi
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class AlertPostTest {
    private val watches = FakeWatches()
    private val alert = FakeAlert()

    private fun TestScope.core() = FakeCore(backgroundScope) { START.plusMillis(currentTime) }.also { it.ports.alert = alert }

    private fun post(core: FbCoreApi, ahead: Duration = Duration.ZERO) = AlertPost(core, watches, core.clock(ahead))

    private fun envelope(id: String, type: String, tag: String, priority: String = "critical", data: String = "{}", minutes: Long = 10): Envelope {
        val button = """{ "id": "help", "label": "Yardım lazım", "kind": "server", "token": "tok-button-$id" }"""
        return Envelope.parse(
            """{ "v": 1, "id": "$id", "type": "$type", "priority": "$priority",
                 "at": "$START", "expiresAt": "${START.plus(Duration.ofMinutes(minutes))}",
                 "notify": { "title": "Ayşe", "tag": "$tag", "actions": [$button] }, "data": $data, "new": "kept" }""",
        )!!
    }

    private val siren = envelope("e-1", "siren.start", "siren:12", data = """{ "answerToken": "tok-siren-12" }""")
    private val sos = envelope("e-2", "sos.start", "sos:s-9", data = """{ "sosId": "s-9", "comingToken": "tok-coming", "seenToken": "tok-seen" }""")
    private val sosEnd = envelope("e-3", "sos.end", "sos:s-9", priority = "high")

    @Test
    fun `an alert reaches the watch exactly as the server wrote it`() = runTest {
        post(core()).arrived(siren)
        assertEquals("w1 /alert ${siren.raw}", watches.sent.single())
        assertTrue(""""new":"kept"""" in watches.sent.single())
    }

    @Test
    fun `everything urgent goes, and besides that the end of an SOS and a question`() = runTest {
        val post = post(core())
        val goes = listOf(
            "sos.start" to "critical", "something.new" to "critical", "reminder.timer" to "critical", "sos.end" to "high", "checkin.ask" to "high",
        )
        val stays = listOf("chat.message" to "high", "place.arrived" to "normal", "sos.reach" to "high", "reminder.dose" to "high")
        for ((i, one) in (goes + stays).withIndex()) post.arrived(envelope("e-$i", one.first, "t-$i", one.second))
        assertEquals(goes.map { "w1 /alert" }, watches.heard())
    }

    @Test
    fun `what ends on the phone ends on the watch, and only once`() = runTest {
        val post = post(core())
        post.arrived(siren)
        watches.heard()
        post.over("chat:4")
        assertEquals(emptyList(), watches.heard())
        repeat(2) { post.over("siren:12") }
        assertEquals("""w1 /alert/end {"tag":"siren:12"}""", watches.sent.single())
    }

    @Test
    fun `news that takes the place of an alert on the phone ends it on the watch`() = runTest {
        val post = post(core())
        post.arrived(envelope("e-1", "timer.alert", "timer:t-5:1"))
        watches.heard()
        assertFalse(post.arrived(envelope("e-2", "timer.over", "timer:t-6:1", priority = "high")))
        assertEquals(emptyList(), watches.heard())
        assertFalse(post.arrived(envelope("e-3", "timer.over", "timer:t-5:1", priority = "high")))
        assertEquals("""w1 /alert/end {"tag":"timer:t-5:1"}""", watches.sent.single())
    }

    @Test
    fun `on a phone with a wrong clock an alert is as fresh for the watch as it is`() = runTest {
        val late = envelope("e-1", "sos.start", "sos:s-9", data = """{ "startedAt": "2026-12-30T09:11:30Z", "alertedAt": "2026-12-30T09:11:31Z", "point": { "at": "2026-12-30T11:11:00.500+02:00", "lat": 40.98 } }""")
        post(core(), ahead = Duration.ofMinutes(-125)).arrived(late)
        val told = watches.sent.single()
        for (time in listOf(""""at":"2026-12-30T07:07:00.000Z"""", """"expiresAt":"2026-12-30T07:17:00.000Z"""", """"startedAt":"2026-12-30T07:06:30.000Z"""", """{"at":"2026-12-30T07:06:00.500Z","lat":40.98}""")) {
            assertTrue(time in told, "$time in $told")
        }
        assertTrue(""""title":"Ayşe"""" in told && """"new":"kept"""" in told)
        assertTrue(""""alertedAt":"2026-12-30T09:11:31Z"""" in told, "the same every time the server rings")
        // Twenty seconds are no matter.
        post(core(), ahead = Duration.ofSeconds(20)).arrived(siren)
        assertEquals("w1 /alert ${siren.raw}", watches.sent.last())
    }

    @Test
    fun `a watch that was away hears it when it is back, but nothing that is over by then`() = runTest {
        val post = post(core())
        watches.mine = listOf(Watch("w1", inReach = false))
        post.arrived(siren)
        post.arrived(envelope("e-9", "checkin.ask", "checkin:c-1"))
        post.over("checkin:c-1")
        watches.mine = listOf(Watch("w1", inReach = true))
        repeat(2) { post.catchUp() }
        assertEquals("w1 /alert ${siren.raw}", watches.sent.single())
    }

    @Test
    fun `an alert that ended while the watch was away ends there when it is back`() = runTest {
        val post = post(core())
        post.arrived(siren)
        watches.mine = listOf(Watch("w1", inReach = false))
        post.over("siren:12")
        assertEquals(listOf("w1 /alert"), watches.heard())
        watches.mine = listOf(Watch("w1", inReach = true))
        repeat(2) { post.catchUp() }
        assertEquals(listOf("w1 /alert/end"), watches.heard())
    }

    @Test
    fun `every watch hears it, whenever it comes`() = runTest {
        val post = post(core())
        post.arrived(siren)
        watches.mine += Watch("w2", inReach = true)
        post.catchUp()
        assertEquals(listOf("w1 /alert", "w2 /alert"), watches.heard())
        post.over("siren:12")
        assertEquals(listOf("w1 /alert/end", "w2 /alert/end"), watches.heard())
    }

    @Test
    fun `nothing is lost when the phone starts again`() = runTest {
        val core = core()
        watches.mine = listOf(Watch("w1", inReach = false))
        post(core).arrived(siren)
        watches.mine = listOf(Watch("w1", inReach = true))
        post(core).catchUp()
        assertEquals("w1 /alert ${siren.raw}", watches.sent.single())
        watches.heard()
        val later = post(core)
        later.catchUp()
        assertEquals(emptyList(), watches.heard())
        later.over("siren:12")
        assertEquals(listOf("w1 /alert/end"), watches.heard())
        assertEquals("""{"cards":[]}""", core.storage.files.values.single())
    }

    @Test
    fun `a broken file or a full phone costs no alert`() = runTest {
        val core = core()
        core.storage.files["wear-alerts"] = """{ "cards": [{ "envelope": 3 }, 4], """
        core.storage.broken = true
        post(core).arrived(siren)
        assertEquals(listOf("w1 /alert"), watches.heard())
    }

    @Test
    fun `during a silent SOS the wrist stays quiet, and hears afterwards what is still going on`() = runTest {
        val post = post(core())
        alert.quiet.value = true
        post.arrived(siren)
        post.arrived(envelope("e-9", "checkin.ask", "checkin:c-1", minutes = 1))
        post.catchUp()
        assertEquals(emptyList(), watches.heard())
        advanceTimeBy(Duration.ofMinutes(2).toMillis())
        alert.quiet.value = false
        post.catchUp()
        assertEquals("w1 /alert ${siren.raw}", watches.sent.single())
    }

    @Test
    fun `an SOS that comes quietly never travels to the wrist, and a card from before goes without a word`() = runTest {
        val post = post(core())
        val quiet = envelope("e-7", "sos.start", "sos:s-9", data = """{ "sosId": "s-9", "quiet": true }""")
        assertFalse(post.arrived(quiet))
        assertFalse(post.arrived(envelope("e-8", "sos.end", "sos:s-9", priority = "high", data = """{ "quiet": true }""")))
        advanceTimeBy(5_000)
        assertEquals(emptyList(), watches.heard())

        // Loud at first, for example while the helper was still far away.
        post.arrived(sos)
        assertEquals(listOf("w1 /alert"), watches.heard())
        post.arrived(quiet)
        advanceTimeBy(5_000)
        assertEquals("""w1 /alert/end {"tag":"sos:s-9"}""", watches.sent.last())
        // Whoever is no longer close by is alarmed as everybody else.
        assertTrue(post.arrived(envelope("e-10", "sos.start", "sos:s-9", data = """{ "sosId": "s-9" }""")))
    }

    @Test
    fun `the news that an SOS is over takes the place of its card`() = runTest {
        val post = post(core())
        post.arrived(sos)
        // fb_alert closes the card first, and then the news of the end goes round.
        launch { post.over("sos:s-9") }
        advanceTimeBy(200)
        post.arrived(sosEnd)
        advanceTimeBy(5_000)
        assertEquals(listOf("w1 /alert ${sos.raw}", "w1 /alert ${sosEnd.raw}"), watches.sent)
    }

    @Test
    fun `an SOS card that is closed on the phone closes on the watch`() = runTest {
        val post = post(core())
        post.arrived(sos)
        watches.heard()
        post.over("sos:s-9")
        assertEquals("""w1 /alert/end {"tag":"sos:s-9"}""", watches.sent.single())
    }

    @Test
    fun `a newer alert with the same tag is told again, and closes the older one with it`() = runTest {
        val post = post(core())
        post.arrived(envelope("e-1", "checkin.ask", "checkin:c-1"))
        watches.mine = listOf(Watch("w1", inReach = false))
        post.arrived(envelope("e-2", "checkin.ask", "checkin:c-1"))
        post.over("checkin:c-1")
        watches.mine = listOf(Watch("w1", inReach = true))
        post.catchUp()
        // It still shows the older one.
        assertEquals(listOf("w1 /alert", "w1 /alert/end"), watches.heard())
    }

    @Test
    fun `it knows which alert a button belongs to`() = runTest {
        val post = post(core())
        listOf(siren, sos).forEach { post.arrived(it) }
        for (token in listOf("tok-coming", "tok-seen", "tok-button-e-2")) assertEquals("e-2", post.answeredBy(token)?.id, token)
        assertEquals("e-1", post.answeredBy("tok-siren-12")?.id)
        assertNull(post.answeredBy("tok-of-yesterday"))
        post.over("siren:12")
        assertNull(post.answeredBy("tok-siren-12"))
    }

    @Test
    fun `a watch that answers hears our answer before it hears that the alert is over`() = runTest {
        val post = post(core())
        post.arrived(siren)
        watches.heard()
        val answered = CompletableDeferred<Unit>()
        launch { post.answering(siren) { answered.await() } }
        runCurrent()
        launch { post.over("siren:12") }
        advanceTimeBy(3_000)
        assertEquals(emptyList(), watches.heard())
        answered.complete(Unit)
        runCurrent()
        assertEquals(listOf("w1 /alert/end"), watches.heard())
    }

    @Test
    fun `nothing of the family is left after signing out`() = runTest {
        val core = core()
        val post = post(core)
        post.arrived(siren)
        assertFalse(core.storage.files.isEmpty())
        post.forget()
        assertTrue(core.storage.files.isEmpty())
        watches.mine += Watch("w2", inReach = true)
        watches.heard()
        post.catchUp()
        assertEquals(emptyList(), watches.heard())
    }

    private companion object {
        val START: Instant = online.fambrella.wear.START
    }
}
