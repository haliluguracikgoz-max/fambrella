package online.fambrella.alert.sos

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
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import online.fambrella.alert.sos.SosRecord.Sms.State
import online.fambrella.core.Reach
import online.fambrella.core.SmsRecipient
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.core.SosStage
import online.fambrella.core.objects
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import online.fambrella.core.texts
import online.fambrella.core.time

@OptIn(ExperimentalCoroutinesApi::class)
class SosDriverTest {
    private val processes = mutableListOf<CoroutineScope>()

    private fun story(tell: suspend TestScope.(FakeWorld) -> Unit) = runTest(timeout = 30.seconds) {
        try {
            tell(start(FakeWorld(testScheduler, process())))
        } finally {
            // Otherwise the clock of the test runs on for ever.
            processes.forEach { it.cancel() }
        }
    }

    private fun TestScope.process() =
        CoroutineScope(StandardTestDispatcher(testScheduler) + SupervisorJob()).also { processes += it }

    private fun TestScope.start(world: FakeWorld): FakeWorld {
        world.driver = SosDriver(world, world.scope)
        world.scope.launch { world.driver.run() }
        runCurrent()
        return world
    }

    private fun TestScope.pass(seconds: Int) {
        advanceTimeBy(seconds * 1000L)
        runCurrent()
    }

    private fun reach(id: String, reached: String = "[]", seen: String = "[]", coming: String = "[]", unreached: String = "[]") =
        parseJsonObject("""{"sosId":"$id","reached":$reached,"seen":$seen,"coming":$coming,"unreached":$unreached}""")!!

    private val zeynepUnreached = """[{"memberId":"m2","name":"Zeynep","phone":"+90 555 000 00 02"}]"""

    @Test fun `with internet the server tells the family and nobody gets an SMS`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, "Asansörde kaldım", null, null)
        assertEquals(SosStage.Sending, w.driver.sos.value?.stage)
        pass(1)
        assertEquals("sos", w.told.first().text("kind"))
        assertEquals("Asansörde kaldım", w.told.first().text("note"))
        assertTrue(w.told.first()["point"] is JsonObject)
        assertEquals(SosStage.Sent, w.driver.sos.value?.stage)
        pass(10)
        w.driver.reached(reach(id, reached = """["m1"]""", seen = """["m2"]"""))
        pass(600)
        assertEquals(emptyList(), w.log("SMS Loud"))
    }

    @Test fun `without an answer for eight seconds everybody on the list gets one SMS, then the server hears whom`() = story { w ->
        w.known = w.point()
        w.online = false
        w.driver.start(SosKind.Sos, null, null, null)
        pass(7)
        assertEquals(emptyList(), w.diary)
        pass(1)
        assertEquals(listOf("8s SMS Loud to Kemal", "8s SMS Loud to Mehmet", "8s SMS Loud to Zeynep"), w.diary)
        pass(3)
        assertEquals(SosStage.Sms, w.driver.sos.value?.stage)
        assertEquals(listOf(Reach.Sms, Reach.Sms, Reach.Unreached, Reach.Sms), w.driver.sos.value?.people?.map { it.reach })

        w.online = true
        w.deliver()
        pass(1)
        assertEquals(listOf("+90 555 000 00 06", "+90 555 000 00 01", "0555 000 00 02"), w.told.last().texts("smsSentTo"))
        pass(600)
        assertEquals(3, w.log("SMS Loud").size)
    }

    @Test fun `whoever the server cannot reach gets an SMS after twenty seconds, and only once`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(11)
        w.driver.reached(reach(id, reached = """["m1"]""", unreached = zeynepUnreached))
        pass(8)
        assertEquals(emptyList(), w.log("SMS Loud"))
        pass(1)
        assertEquals(listOf("20s SMS Loud to Zeynep"), w.log("SMS Loud"))
        w.driver.reached(reach(id, reached = """["m1"]""", unreached = zeynepUnreached))
        pass(60)
        assertEquals(1, w.log("SMS Loud").size)
        assertEquals(listOf("+90 555 000 00 02"), w.told.last().texts("smsSentTo"))
    }

    /** What the server says as soon as the first phone rings. Of the others it says nothing yet. */
    private fun early(id: String, reached: String) = JsonObject(reach(id, reached) + ("complete" to JsonPrimitive(false)))

    @Test fun `good news after a second holds back no message to whoever was not reached`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(1)
        w.driver.reached(early(id, """["m1"]"""))
        assertEquals(listOf("Mehmet" to Reach.Reached), w.driver.sos.value?.people?.filter { it.reach == Reach.Reached }?.map { it.name to it.reach })
        pass(10)
        w.driver.reached(reach(id, reached = """["m1"]""", unreached = zeynepUnreached))
        pass(8)
        assertEquals(emptyList(), w.log("SMS Loud"))
        pass(300)
        assertEquals("20s SMS Loud to Zeynep", w.log("SMS Loud").first())
    }

    @Test fun `everybody's phone rings after a second, and nobody gets a message`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(1)
        w.driver.reached(early(id, """["m1"]"""))
        w.driver.reached(early(id, """["m1","m2"]"""))
        pass(10)
        w.driver.reached(reach(id, reached = """["m1","m2"]"""))
        pass(168)
        assertEquals(emptyList(), w.log("SMS Loud"))
    }

    @Test fun `when the connection breaks after the first good news, everybody else gets a message`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(1)
        w.driver.reached(early(id, """["m1"]"""))
        w.online = false
        pass(18)
        assertEquals(emptyList(), w.log("SMS Loud"))
        pass(1)
        assertEquals(listOf("20s SMS Loud to Kemal", "20s SMS Loud to Zeynep"), w.log("SMS Loud"))
        // Mehmet's phone rang. As always he gets one too when nobody has reacted after three minutes.
        pass(159)
        assertEquals(2, w.log("SMS Loud").size)
    }

    @Test fun `also when whoever was reached first has looked already`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(1)
        w.driver.reached(JsonObject(reach(id, seen = """["m1"]""") + ("complete" to JsonPrimitive(false))))
        w.online = false
        pass(600)
        assertEquals(listOf("20s SMS Loud to Kemal", "20s SMS Loud to Zeynep"), w.log("SMS Loud"))
    }

    @Test fun `when it breaks after the full report, that one counts`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(1)
        w.driver.reached(early(id, """["m1"]"""))
        pass(10)
        w.driver.reached(reach(id, seen = """["m1"]""", unreached = zeynepUnreached))
        w.online = false
        pass(600)
        assertEquals(listOf("20s SMS Loud to Zeynep"), w.log("SMS Loud"))
    }

    @Test fun `the full report stays when an early one overtakes it`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(11)
        w.driver.reached(reach(id, seen = """["m1"]""", unreached = zeynepUnreached))
        val before = w.driver.sos.value?.people
        w.driver.reached(early(id, """["m1"]"""))
        assertEquals(before, w.driver.sos.value?.people)
        w.online = false
        pass(600)
        assertEquals(listOf("20s SMS Loud to Zeynep"), w.log("SMS Loud"))
    }

    /** The first good news has come, and then the phone starts anew, without internet. */
    private fun TestScope.restarted(w: FakeWorld): Pair<String, FakeWorld> {
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(1)
        w.driver.reached(early(id, """["m1"]"""))
        pass(4)
        w.scope.cancel()
        val next = FakeWorld(testScheduler, process())
        next.disk = w.disk
        next.boot = 2
        next.bootedAt = testScheduler.currentTime
        next.known = next.point()
        next.online = false
        return id to start(next)
    }

    @Test fun `a phone that restarts after the first good news still knows of whom nothing was said`() = story { w ->
        val (_, next) = restarted(w)
        assertEquals(listOf("Mehmet"), next.driver.sos.value?.people?.filter { it.reach == Reach.Reached }?.map { it.name })
        pass(60)
        assertEquals(listOf("Kemal", "Zeynep"), next.log("SMS Loud").map { it.substringAfterLast(' ') })
    }

    @Test fun `and with the full report after the restart it does as that says`() = story { w ->
        val (id, next) = restarted(w)
        next.driver.reached(reach(id, unreached = zeynepUnreached))
        assertEquals(listOf("Mehmet"), next.driver.sos.value?.people?.filter { it.reach == Reach.Reached }?.map { it.name })
        pass(60)
        assertEquals(listOf("Zeynep"), next.log("SMS Loud").map { it.substringAfterLast(' ') })
    }

    @Test fun `when only the second report is lost, the server is asked`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(1)
        w.driver.reached(early(id, """["m1"]"""))
        w.answer = { w.sos(it.text("id")!!, """[{"memberId":"m1","reached":true},{"memberId":"m2","reached":true}]""") }
        pass(160)
        assertEquals(emptyList(), w.log("SMS Loud"))
        assertEquals(listOf("Mehmet", "Zeynep"), w.driver.sos.value?.people?.filter { it.reach == Reach.Reached }?.map { it.name })
    }

    @Test fun `good news about a silent SOS leaves no message on the phone, also when the connection breaks`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Silent, null, null, null)
        pass(1)
        w.driver.reached(early(id, """["m1"]"""))
        w.online = false
        pass(178)
        assertEquals(emptyList(), w.texts())
    }

    @Test fun `an SMS that waits for a signal is dropped when the server has reached the person meanwhile`() = story { w ->
        w.known = w.point()
        w.online = false
        w.network = { _, tries -> if (tries < 4) State.Waiting else State.Sent }
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(10)
        assertEquals(3, w.log("SMS Loud").size)
        w.online = true
        w.deliver()
        pass(1)
        w.driver.reached(reach(id, reached = """["m1","m2"]"""))
        pass(120)
        // Kemal is not in the family: the server cannot tell him, so his message is tried until it goes out.
        assertEquals(4, w.log("SMS Loud to Kemal").size)
        assertEquals(1, w.log("SMS Loud to Mehmet").size)
        assertEquals(1, w.log("SMS Loud to Zeynep").size)
    }

    @Test fun `when there is nobody the server could tell, the SMS goes out at once`() = story { w ->
        w.known = w.point()
        w.answer = { w.sos(it.text("id")!!, "[]") }
        w.driver.start(SosKind.Sos, null, null, null)
        pass(1)
        assertEquals(3, w.log("SMS Loud").size)
        pass(3)
        assertEquals(SosStage.Sms, w.driver.sos.value?.stage)
    }

    @Test fun `whoever was removed from the last family still has their emergency contacts, at once`() = story { w ->
        w.known = w.point()
        w.answer = { parseJsonObject("""{"items":[]}""") }
        w.driver.start(SosKind.Sos, null, null, null)
        pass(1)
        assertEquals(3, w.log("SMS Loud").size)
    }

    @Test fun `a server that refuses is like no server, and is tried again every minute`() = story { w ->
        w.known = w.point()
        w.refuses = true
        w.driver.start(SosKind.Sos, null, null, null)
        pass(1)
        assertEquals(3, w.log("SMS Loud").size)
        w.refuses = false
        w.answer = { w.sos(it.text("id")!!, """[{"memberId":"m1","reached":true}]""") }
        pass(120)
        assertEquals(SosStage.Sent, w.driver.sos.value?.stage)
        assertEquals(3, w.log("SMS Loud").size)
    }

    @Test fun `the first message to the server has the known place, the second the fresh one`() = story { w ->
        w.known = w.point(at = w.zero.minusSeconds(900))
        w.found = w.point(at = w.zero.plusSeconds(3))
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(5)
        w.driver.reached(reach(id, reached = """["m1","m2"]"""))
        assertEquals(listOf("2026-12-30T10:50:00.000Z", "2026-12-30T11:05:03.000Z"), w.told.map { (it["point"] as JsonObject).text("at") })
        pass(170)
        assertEquals(2, w.told.size)
    }

    @Test fun `a rough place is told at once, and an exact one as soon as there is one`() = story { w ->
        w.findMs = 1000
        w.found = w.point(at = w.zero.plusSeconds(1), accuracy = 1800f)
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(5)
        w.driver.reached(reach(id, reached = """["m1","m2"]"""))
        w.found = w.point(at = w.zero.plusSeconds(12))
        pass(120)
        assertEquals(
            listOf(null, "2026-12-30T11:05:01.000Z", "2026-12-30T11:05:12.000Z"),
            w.told.map { (it["point"] as? JsonObject)?.text("at") },
        )
    }

    @Test fun `without any place the SMS waits a moment longer for one`() = story { w ->
        w.online = false
        w.findMs = 11_000
        w.found = w.point(at = w.zero.plusSeconds(10))
        w.driver.start(SosKind.Sos, null, null, null)
        pass(10)
        assertEquals(emptyList(), w.diary)
        pass(1)
        assertEquals("11s SMS Loud to Kemal", w.diary.first())
    }

    @Test fun `without a place at all the SMS goes out after fifteen seconds`() = story { w ->
        w.online = false
        w.findMs = 60_000
        w.driver.start(SosKind.Sos, null, null, null)
        pass(15)
        assertEquals("15s SMS Loud to Kemal without place", w.diary.first())
    }

    @Test fun `a phone that does not look for a place does not wait for one`() = story { w ->
        w.online = false
        w.findMs = 0
        w.driver.start(SosKind.Sos, null, null, null)
        pass(8)
        assertEquals("8s SMS Loud to Kemal without place", w.diary.first())
        assertTrue(w.told.isEmpty())
    }

    @Test fun `ended within the first seconds nobody hears of it`() = story { w ->
        w.online = false
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(4)
        w.driver.end(id, SosEnd.Mistake)
        pass(60)
        assertEquals(listOf("4s end mistake"), w.diary)
        assertNull(w.driver.sos.value)
        assertNull(w.disk)
    }

    @Test fun `whoever got an SMS hears when it is over`() = story { w ->
        w.known = w.point()
        w.online = false
        w.network = { phone, _ -> if (phone.endsWith("06")) State.Failed else State.Sent }
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(30)
        w.driver.end(id, SosEnd.Safe)
        assertNull(w.driver.sos.value)
        pass(10)
        assertEquals(listOf("30s end safe", "30s SMS Clear to Mehmet", "30s SMS Clear to Zeynep"), w.diary.takeLast(3))
        assertNull(w.disk)
    }

    @Test fun `a message without a result is sent again after two minutes`() = story { w ->
        w.known = w.point()
        w.online = false
        w.setup = w.setup.copy(loudRecipients = w.setup.loudRecipients.take(1))
        w.network = { _, tries -> if (tries == 1) null else State.Sent }
        w.driver.start(SosKind.Sos, null, null, null)
        pass(127)
        assertEquals(1, w.log("SMS Loud").size)
        pass(8)
        assertEquals(2, w.log("SMS Loud").size)
    }

    @Test fun `in airplane mode nothing is tried, and everything at once when it ends`() = story { w ->
        w.known = w.point()
        w.online = false
        w.radioOff = true
        w.driver.start(SosKind.Sos, null, null, null)
        pass(300)
        assertEquals(emptyList(), w.diary)
        w.radioOff = false
        w.driver.radioBack()
        pass(1)
        assertEquals(3, w.log("300s SMS Loud").size)
    }

    @Test fun `when no phone rang within twenty seconds everybody gets the SMS, from outside the family too`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(11)
        w.driver.reached(reach(id, unreached = zeynepUnreached))
        pass(8)
        assertEquals(emptyList(), w.texts())
        pass(1)
        assertEquals(listOf("20s SMS Loud to Kemal", "20s SMS Loud to Mehmet", "20s SMS Loud to Zeynep"), w.log("SMS Loud"))
    }

    @Test fun `when nobody reacts for three minutes everybody gets the SMS, although phones rang`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(11)
        w.driver.reached(reach(id, reached = """["m1"]""", unreached = zeynepUnreached))
        pass(168)
        assertEquals(listOf("20s SMS Loud to Zeynep"), w.texts())
        pass(1)
        assertEquals(listOf("20s SMS Loud to Zeynep", "180s SMS Loud to Kemal", "180s SMS Loud to Mehmet"), w.texts())
        pass(600)
        assertEquals(3, w.texts().size)
        assertEquals(listOf("+90 555 000 00 02", "+90 555 000 00 06", "+90 555 000 00 01"), w.told.last().texts("smsSentTo"))
    }

    @Test fun `when somebody has looked in time the others are spared the SMS`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(11)
        w.driver.reached(reach(id, reached = """["m1","m2"]"""))
        pass(160)
        w.driver.reached(reach(id, reached = """["m2"]""", seen = """["m1"]"""))
        pass(3600)
        assertEquals(emptyList(), w.texts())
    }

    @Test fun `a silent SOS goes to its own list only, and only when nobody's phone rang`() = story { w ->
        w.known = w.point()
        w.online = false
        val id = w.driver.start(SosKind.Silent, null, null, null)
        assertTrue(w.driver.quiet.value)
        pass(30)
        assertEquals(listOf("8s SMS Silent to Zeynep"), w.diary)
        w.driver.reached(reach(id, unreached = """[{"memberId":"m1","name":"Mehmet","phone":"+90 555 000 00 01"}]"""))
        pass(30)
        assertEquals(1, w.texts().size)
        assertEquals(listOf("Mehmet" to Reach.Unreached, "Zeynep" to Reach.Sms), w.driver.sos.value?.people?.map { it.name to it.reach })
        w.driver.end(id, SosEnd.Safe)
        assertFalse(w.driver.quiet.value)
        pass(5)
        assertEquals("60s SMS Clear to Zeynep", w.diary.last())
    }

    @Test fun `once somebody knows of a silent SOS no message is left behind on the phone`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Silent, null, null, null)
        pass(11)
        w.driver.reached(reach(id, reached = """["m1"]""", unreached = zeynepUnreached))
        pass(120)
        assertEquals(emptyList(), w.texts())
        assertEquals(listOf("Mehmet" to Reach.Reached, "Zeynep" to Reach.Unreached), w.driver.sos.value?.people?.map { it.name to it.reach })
    }

    @Test fun `when nobody reacts to a silent SOS for three minutes its own list gets the SMS`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Silent, null, null, null)
        pass(11)
        w.driver.reached(reach(id, reached = """["m1"]"""))
        pass(168)
        assertEquals(emptyList(), w.texts())
        pass(600)
        assertEquals(listOf("180s SMS Silent to Zeynep"), w.texts())
    }

    private fun near(id: String, quiet: String, reached: String = "[]") =
        parseJsonObject("""{"sosId":"$id","reached":$reached,"seen":[],"coming":[],"complete":true,"quiet":$quiet,"unreached":[]}""")!!

    @Test fun `whoever is told without a sound gets no SMS either, and nothing when it is over`() = story { w ->
        w.known = w.point()
        // Zeynep stands on the list as a contact, too, with her number written in another way.
        w.setup = w.setup.copy(silentRecipients = listOf(SmsRecipient("Teyzem", "0555 000 00 02"), SmsRecipient("Kemal", "+90 555 000 00 06")))
        val id = w.driver.start(SosKind.Silent, null, null, null)
        pass(11)
        w.driver.reached(near(id, """["m2"]"""))
        pass(8)
        assertEquals(emptyList(), w.texts())
        pass(600)
        assertEquals(listOf("20s SMS Silent to Kemal"), w.texts())
        val dart = SosView.json(w.driver.current.value!!, w.setup, true)
        assertEquals(listOf("m2"), dart.texts("near"))
        assertEquals(emptyList(), dart.texts("reached"))
        assertEquals(listOf("Kemal"), dart.objects("sms").map { it.text("name") }, "nobody who will get no message stands there")
        w.driver.end(id, SosEnd.Safe)
        pass(60)
        assertEquals(listOf("20s SMS Silent to Kemal", "619s SMS Clear to Kemal"), w.texts())
    }

    @Test fun `also when phones rang elsewhere and nobody has looked, and after a restart without internet`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Silent, null, null, null)
        pass(11)
        w.driver.reached(near(id, """["m2"]""", reached = """["m1"]"""))
        pass(4)
        w.scope.cancel()
        val next = FakeWorld(testScheduler, process())
        next.disk = w.disk
        next.boot = 2
        next.bootedAt = testScheduler.currentTime
        next.known = next.point()
        next.online = false
        start(next)
        pass(900)
        assertEquals(emptyList(), next.texts())
    }

    @Test fun `whoever has gone away meanwhile may get it`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Silent, null, null, null)
        pass(11)
        w.driver.reached(near(id, """["m2"]"""))
        pass(49)
        assertEquals(emptyList(), w.texts())
        w.driver.reached(near(id, "[]"))
        pass(1)
        assertEquals(listOf("60s SMS Silent to Zeynep"), w.texts())
    }

    @Test fun `an SMS that waited for a signal is dropped when the server says that its phone must not ring`() = story { w ->
        w.known = w.point()
        w.online = false
        w.radioOff = true
        val id = w.driver.start(SosKind.Silent, null, null, null)
        pass(30)
        w.driver.reached(near(id, """["m2"]"""))
        w.radioOff = false
        w.driver.radioBack()
        pass(600)
        assertEquals(emptyList(), w.texts())
    }

    @Test fun `without a report everybody on the list gets it, close by or not`() = story { w ->
        w.known = w.point()
        w.online = false
        w.driver.start(SosKind.Silent, null, null, null)
        pass(600)
        assertEquals(listOf("8s SMS Silent to Zeynep"), w.texts())
    }

    @Test fun `made loud, it is said to everybody`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Silent, null, null, null)
        pass(11)
        w.driver.reached(near(id, """["m2"]"""))
        pass(30)
        w.online = false
        w.driver.start(SosKind.Sos, null, null, null)
        pass(30)
        assertEquals(1, w.log("SMS Loud to Zeynep").size)
    }

    @Test fun `signed out in the middle of it, its phone still does not ring`() = story { w ->
        w.known = w.point()
        w.setup = w.setup.copy(silentRecipients = w.setup.silentRecipients + SmsRecipient("Kemal", "+90 555 000 00 06"))
        val id = w.driver.start(SosKind.Silent, null, null, null)
        pass(12)
        w.driver.reached(near(id, """["m2"]""", reached = """["m1"]"""))
        w.scope.launch { w.driver.clear() }
        runCurrent()
        w.setup = SosSetup(myName = "Kemal")
        pass(900)
        assertEquals(listOf("Kemal"), w.texts().map { it.substringAfterLast(' ') })
    }

    @Test fun `a silent SOS never opens the SMS app`() = story { w ->
        w.known = w.point()
        w.online = false
        w.direct = false
        w.driver.start(SosKind.Silent, null, null, null)
        pass(60)
        assertEquals(emptyList(), w.driver.byHand.value)
    }

    @Test fun `without a list of its own a silent SOS sends no SMS at all`() = story { w ->
        w.known = w.point()
        w.online = false
        w.setup = w.setup.copy(silentRecipients = emptyList())
        w.driver.start(SosKind.Silent, null, null, null)
        pass(120)
        assertEquals(emptyList(), w.diary)
    }

    @Test fun `a silent SOS can become loud and then begins anew for everybody`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Silent, null, null, null)
        pass(60)
        w.online = false
        assertEquals(id, w.driver.start(SosKind.Sos, null, null, null))
        assertFalse(w.driver.quiet.value)
        assertEquals(SosKind.Sos, w.driver.sos.value?.kind)
        assertEquals(w.zero.plusSeconds(60), w.driver.sos.value?.startedAt)
        pass(8)
        assertEquals(3, w.log("68s SMS Loud").size)
        // Never back.
        assertEquals(id, w.driver.start(SosKind.Silent, null, null, null))
        assertFalse(w.driver.quiet.value)
    }

    @Test fun `the answer to the silent call does not count for the loud one`() = story { w ->
        w.known = w.point()
        w.answer = { w.sos(it.text("id")!!, """[{"memberId":"m1"}]""", ""","kind":"silent"""") }
        w.driver.start(SosKind.Silent, null, null, null)
        w.driver.start(SosKind.Sos, null, null, null)
        pass(9)
        assertEquals(3, w.log("SMS Loud").size)
    }

    @Test fun `a crash that the phone suspects during a silent SOS changes nothing`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Silent, null, null, null)
        pass(5)
        val before = w.driver.current.value
        assertEquals(id, w.driver.start(SosKind.Crash, null, null, null))
        assertEquals(before, w.driver.current.value)
        assertTrue(w.driver.quiet.value)
    }

    @Test fun `a second start joins the running SOS`() = story { w ->
        val first = w.driver.start(SosKind.Sos, null, null, null)
        assertEquals(first, w.driver.start(SosKind.Crash, null, "other", null))
        assertEquals(SosKind.Sos, w.driver.sos.value?.kind)
    }

    @Test fun `it goes on after the phone was restarted`() = story { w ->
        w.known = w.point()
        w.online = false
        w.network = { phone, _ -> if (phone.endsWith("06")) State.Sent else null }
        val id = w.driver.start(SosKind.Sos, "Yardım", null, null)
        pass(12)
        assertNotNull(w.disk)

        w.scope.cancel()
        val next = FakeWorld(testScheduler, process())
        next.disk = w.disk
        next.boot = 2
        next.bootedAt = testScheduler.currentTime
        next.known = next.point()
        start(next)
        pass(20)
        assertEquals(id, next.driver.sos.value?.id)
        assertEquals("Yardım", next.told.first().text("note"))
        // Kemal had his message. The result of the other two got lost with the restart.
        assertEquals(emptyList(), next.log("to Kemal"))
        assertEquals(1, next.log("SMS Loud to Mehmet").size)
    }

    @Test fun `a phone that is signed out in the middle of it goes on by SMS, to the lists it had`() = story { w ->
        val id = w.driver.start(SosKind.Silent, null, null, null)
        pass(12)
        w.driver.reached(reach(id, seen = """["m2"]"""))
        pass(3)
        assertEquals(emptyList(), w.texts())
        // Somebody takes the phone out of the account, and signs in as somebody else.
        w.scope.launch { w.driver.clear() }
        runCurrent()
        w.setup = SosSetup(myName = "Kemal", silentRecipients = listOf(SmsRecipient("Nermin", "+90 555 000 00 05")))
        w.disk = null
        w.driver.writeAgain()
        pass(5)
        assertEquals(listOf("15s SMS Silent to Zeynep"), w.texts().map { it.removeSuffix(" without place") })
        assertEquals("Ayşe", w.driver.current.value?.name)
        assertTrue(w.driver.quiet.value)
        assertNotNull(w.disk)
        val told = w.told.size
        pass(900)
        assertEquals(1, w.texts().size)
        w.driver.end(id, SosEnd.Safe)
        pass(5)
        // The server is not told anything in the name of the next one who signs in.
        assertEquals(told, w.told.size)
        assertTrue(w.log("end").isEmpty())
        assertEquals(listOf("Silent", "Clear"), w.texts().map { it.split(" ")[2] })
        assertFalse(w.driver.quiet.value)
        assertNull(w.driver.current.value)
    }

    @Test fun `signing out without an SOS leaves nothing behind`() = story { w ->
        w.driver.start(SosKind.Sos, null, null, null)
        pass(2)
        w.driver.end(w.driver.sos.value!!.id, SosEnd.Safe)
        w.scope.launch { w.driver.clear() }
        pass(1)
        assertNull(w.disk)
        assertNull(w.driver.current.value)
    }

    @Test fun `whoever signs out during an SOS and is safe is not forgotten before the server has heard it`() = story { w ->
        w.endMs = 2500
        w.driver.start(SosKind.Sos, null, null, null)
        pass(2)
        // The core waits with signing out until the SOS is over, and then does it at once.
        w.driver.end(w.driver.sos.value!!.id, SosEnd.Safe)
        var done = false
        w.scope.launch { w.driver.clear(); w.note("signed out"); done = true }
        pass(2)
        assertFalse(done)
        pass(2)
        assertEquals(listOf("2s end safe", "4s over at the server", "4s signed out"), w.diary.takeLast(3))
        assertNull(w.driver.current.value)
    }

    @Test fun `signing out right after an SOS, whoever has got a message still hears that all is well`() = story { w ->
        w.online = false
        w.driver.start(SosKind.Sos, null, null, null)
        pass(20)
        val told = w.texts().size
        assertTrue(told > 0)
        w.driver.end(w.driver.sos.value!!.id, SosEnd.Safe)
        w.scope.launch { w.driver.clear() }
        pass(10)
        // Everybody who read that Ayşe needs help, and nobody else.
        assertEquals(told, w.texts().count { "SMS Clear" in it })
        assertNull(w.driver.sos.value)
        pass(3600)
        assertNull(w.driver.current.value)
        assertNull(w.disk)
    }

    @Test fun `a phone that hears nothing ends it by itself after twelve hours, and does not say that all is well`() = story { w ->
        w.online = false
        w.driver.start(SosKind.Silent, null, null, null)
        pass(12 * 3600)
        assertTrue(w.driver.quiet.value)
        pass(600)
        assertFalse(w.driver.quiet.value)
        assertEquals(listOf("Silent", "Clear"), w.texts().map { it.split(" ")[2] })
        assertTrue(w.log("end").isEmpty())
    }

    @Test fun `the server says that somebody else has ended it`() = story { w ->
        w.known = w.point()
        w.driver.start(SosKind.Sos, null, null, null)
        pass(30)
        assertNotNull(w.driver.sos.value)
        w.answer = { w.sos(it.text("id")!!, """[{"memberId":"m1"}]""", ""","endedAt":"2026-12-30T11:05:29Z","endedBy":"m1","reason":"helped"""") }
        w.driver.doubted()
        pass(1)
        assertNull(w.driver.sos.value)
        assertEquals(emptyList(), w.log("end"))
        // Those who got a message hear that it is over, but not that all is well.
        assertEquals(false, w.driver.current.value?.ending?.confirmed)
    }

    @Test fun `ended on another device of the person it is confirmed`() = story { w ->
        w.known = w.point()
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(25)
        w.driver.endedElsewhere(parseJsonObject("""{"sosId":"$id","reason":"mistake","endedBy":"me"}""")!!)
        assertEquals(SosEnd.Mistake to true, w.driver.current.value?.ending?.let { it.reason to it.confirmed })
    }

    @Test fun `the server is asked again when it says nothing about anybody`() = story { w ->
        w.known = w.point()
        w.answer = { w.sos(it.text("id")!!, if (w.told.size < 2) """[{"memberId":"m1"},{"memberId":"m2"}]""" else """[{"memberId":"m1","reached":true},{"memberId":"m2","reached":false}]""") }
        w.driver.start(SosKind.Sos, null, null, null)
        pass(16)
        assertEquals(2, w.told.size)
        // The link is down, but the answer tells the same: only Zeynep needs a message.
        pass(6)
        assertEquals(listOf("20s SMS Loud to Zeynep"), w.log("SMS Loud"))
        pass(150)
        assertEquals(1, w.log("SMS Loud").size)
    }

    @Test fun `an emergency that began on the tablet keeps its name`() = story { w ->
        w.known = w.point()
        w.answer = { w.sos("from-the-tablet", """[{"memberId":"m1"}]""") }
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(11)
        assertEquals("from-the-tablet", w.driver.sos.value?.id)
        w.driver.reached(reach("from-the-tablet", reached = """["m1"]"""))
        assertEquals(Reach.Reached, w.driver.sos.value?.people?.first()?.reach)
        w.driver.end(id, SosEnd.Safe)
        assertNull(w.driver.sos.value)
    }

    @Test fun `when nothing goes out at all that is said`() = story { w ->
        w.known = w.point()
        w.online = false
        w.radioOff = true
        w.driver.start(SosKind.Sos, null, null, null)
        pass(19)
        assertFalse(SosPlan.nobodyKnows(w.driver.current.value!!, w.now()))
        pass(1)
        assertTrue(SosPlan.nobodyKnows(w.driver.current.value!!, w.now()))
        w.radioOff = false
        w.driver.radioBack()
        pass(3)
        assertFalse(SosPlan.nobodyKnows(w.driver.current.value!!, w.now()))
    }

    @Test fun `a full disk stops nothing`() = story { w ->
        w.known = w.point()
        w.online = false
        w.diskFull = true
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(12)
        assertEquals(3, w.log("SMS Loud").size)
        w.driver.end(id, SosEnd.Safe)
        pass(5)
        assertEquals(3, w.log("SMS Clear").size)
    }

    @Test fun `without the permission the messages are kept for the person to send`() = story { w ->
        w.known = w.point()
        w.online = false
        w.direct = false
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(8)
        assertEquals(emptyList(), w.diary)
        assertEquals(listOf("Kemal", "Mehmet", "Zeynep"), w.driver.byHand.value.map { it.name })
        w.driver.end(id, SosEnd.Safe)
        pass(1)
        assertEquals(emptyList(), w.driver.byHand.value, "nobody has got one")
    }

    @Test fun `opening a message by hand never counts as sent, and the way to it stays open`() = story { w ->
        w.known = w.point()
        w.online = false
        w.direct = false
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(8)
        fun names() = w.driver.byHand.value.map { it.name }
        fun open() = w.driver.openedByHand(w.driver.byHand.value.first().key)
        // The next one first, and when all were opened, all of them again in the same order.
        open()
        pass(1)
        assertEquals(listOf("Mehmet", "Zeynep", "Kemal"), names())
        repeat(2) { open(); pass(1) }
        assertEquals(listOf("Kemal", "Mehmet", "Zeynep"), names())
        open()
        pass(20)
        assertEquals(listOf("Mehmet", "Zeynep", "Kemal"), names())
        // Neither the phone nor the server says that anybody has one.
        val r = w.driver.current.value!!
        assertEquals(emptyList(), SosPlan.smsTo(r))
        assertEquals("[]", SosPlan.body(r)["smsSentTo"].toString())
        assertTrue(SosPlan.nobodyKnows(r, w.now()))
        assertEquals(SosStage.Sending, w.driver.sos.value?.stage)
        assertTrue(w.driver.sos.value!!.people.none { it.reach == Reach.Sms })
        assertTrue(SosView.json(r, w.setup, canText = false).toString().let { "\"none\"" in it && "\"sent\"" !in it })
        // It is not forgotten when the process ends either.
        assertEquals(r, SosRecord.parse(r.toJson()))
        // Whoever may have got one is told by hand that all is well, for as often as the person likes.
        w.driver.end(id, SosEnd.Safe)
        pass(1)
        assertEquals(listOf("Kemal", "Mehmet", "Zeynep"), names().sorted())
        assertTrue(w.driver.byHand.value.all { it.what == SosRecord.Sms.What.Clear })
        val first = w.driver.byHand.value.first()
        open()
        pass(1)
        assertTrue(w.driver.byHand.value.any { it.key == first.key }, "it may be opened again")
    }

    @Test fun `only those who were opened by hand are told by hand that it is over`() = story { w ->
        w.known = w.point()
        w.online = false
        w.direct = false
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(8)
        w.driver.openedByHand(w.driver.byHand.value.first().key)
        w.driver.end(id, SosEnd.Safe)
        pass(1)
        assertEquals(listOf("Kemal"), w.driver.byHand.value.map { it.name })
        // Once this phone may send them by itself, nobody has to do it by hand.
        w.direct = true
        w.driver.wake()
        pass(5)
        assertEquals(emptyList(), w.driver.byHand.value)
        assertEquals(1, w.log("SMS Clear to Kemal").size)
    }

    @Test fun `in airplane mode no message is offered as ready, and as soon as it ends all of them are`() = story { w ->
        w.known = w.point()
        w.online = false
        w.direct = false
        w.radioOff = true
        w.driver.start(SosKind.Sos, null, null, null)
        pass(60)
        assertEquals(emptyList(), w.driver.byHand.value)
        w.radioOff = false
        w.driver.radioBack()
        pass(1)
        assertEquals(listOf("Kemal", "Mehmet", "Zeynep"), w.driver.byHand.value.map { it.name })
        // And back again: what cannot leave is taken away.
        w.radioOff = true
        w.driver.wake()
        pass(1)
        assertEquals(emptyList(), w.driver.byHand.value)
    }

    @Test fun `an SOS of another device is ended on the server`() = story { w ->
        w.driver.end("from-the-tablet", SosEnd.Safe)
        pass(1)
        assertEquals(listOf("0s end safe", "0s over at the server"), w.diary)
    }

    @Test fun `what dart gets`() = story { w ->
        w.known = w.point()
        w.online = false
        w.network = { phone, _ -> if (phone.endsWith("01")) State.Failed else State.Sent }
        val id = w.driver.start(SosKind.Sos, null, "0b7a", null)
        fun json(canText: Boolean = true) = SosView.json(w.driver.current.value!!, w.setup, canText)
        fun texts(canText: Boolean = true) = json(canText).objects("sms").map { "${it.text("name")} ${it.text("state")}" }

        // Whom to call is known from the first moment, also where nothing can be sent.
        assertEquals(listOf("Kemal waiting", "Mehmet waiting", "Zeynep waiting"), texts())
        assertEquals(listOf("Kemal none", "Mehmet none", "Zeynep none"), texts(canText = false))
        pass(9)
        assertEquals(listOf("Kemal sending", "Mehmet sending", "Zeynep sending"), texts())
        pass(2)
        assertEquals(listOf("Kemal sent", "Mehmet failed", "Zeynep sent"), texts())
        assertEquals("""{"memberId":"m2","name":"Zeynep","phone":"0555 000 00 02","state":"sent"}""", json().objects("sms").last().toString())
        assertEquals(id, json().text("id"))
        assertEquals("sending", json().text("stage"))
        assertEquals(w.zero, json().time("startedAt"))
        assertEquals("[]", json()["unreached"].toString())
        assertFalse(json().containsValue(JsonNull))
    }

    @Test fun `whoever leaves the list still stands in it once they got a message`() = story { w ->
        w.online = false
        w.driver.start(SosKind.Silent, null, null, null)
        pass(16)
        w.setup = w.setup.copy(silentRecipients = listOf(SmsRecipient("Kemal", "+90 555 000 00 06")))
        fun texts() = SosView.json(w.driver.current.value!!, w.setup, true).objects("sms").map { it.text("name") }
        assertEquals(listOf("Kemal", "Zeynep"), texts())
        w.driver.end(w.driver.current.value!!.id, SosEnd.Safe)
        assertEquals(listOf("Zeynep"), texts())
    }

    @Test fun `what dart gets when the server knows`() = story { w ->
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(2)
        w.driver.reached(reach(id, reached = """["m1"]""", seen = """["m1"]""", unreached = zeynepUnreached))
        pass(1)
        fun json() = SosView.json(w.driver.current.value!!, w.setup, true)
        assertEquals("sent", json().text("stage"))
        assertEquals(listOf("m1"), json().texts("reached"))
        assertEquals(listOf("m1"), json().texts("seen"))
        assertEquals(emptyList(), json().texts("coming"))
        assertEquals(zeynepUnreached, json()["unreached"].toString())
        w.driver.end(id, SosEnd.Safe)
        assertEquals("ended", json().text("stage"))
    }

    @Test fun `safe turns out to have been a mistake`() = story { w ->
        val id = w.driver.start(SosKind.Sos, null, null, null)
        pass(5)
        w.driver.end(id, SosEnd.Safe)
        pass(20)
        assertNull(w.driver.current.value)
        w.driver.end(id, SosEnd.Mistake)
        pass(1)
        assertEquals(listOf("5s end safe", "25s end mistake"), w.log("end"))
    }
}
