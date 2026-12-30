package online.fambrella.wear

import android.app.Application
import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.buildJsonObject
import online.fambrella.core.Delivery
import online.fambrella.core.DeviceSession
import online.fambrella.core.Envelope
import online.fambrella.core.SosKind
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import online.fambrella.watchlink.Result
import online.fambrella.watchlink.WatchApp
import online.fambrella.watchlink.WatchLink
import online.fambrella.watchlink.helpSosId
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [37])
class RequestsTest {
    private val context: Application = RuntimeEnvironment.getApplication()
    private val watches = FakeWatches()
    private val alert = FakeAlert()
    private lateinit var core: FakeCore
    private lateinit var alerts: AlertPost
    private lateinit var requests: Requests

    private val offline = "Telefonunun interneti yok. Bağlanınca gönderilecek."

    /** Runs with everything in place, and makes sure that the watch never waits longer than it would. */
    private fun test(block: suspend TestScope.() -> Unit) = runTest {
        core = FakeCore(backgroundScope, context) { START.plusMillis(currentTime) }.also { it.ports.alert = alert }
        alerts = AlertPost(core, watches, core.clock())
        requests = Requests(context, core, SummaryPost(context, core, watches, core.clock(), health = true), alerts, WatchSos(core), Opener(context, core), core.clock())
        block()
    }

    private suspend fun ask(path: String, message: String = ""): Result? {
        var result: Result? = null
        within(7_000) {
            requests.handle(path, """{ "requestId": "r-1", "new": true$message }""".encodeToByteArray()) {
                assertNull(result, "answered twice")
                result = it
            }
        }
        return result
    }

    private suspend fun arrive(type: String, tag: String, data: String, actions: String = "") = alerts.arrived(
        Envelope.parse(
            """{ "id": "e-$tag", "type": "$type", "priority": "critical", "at": "$START", "expiresAt": "2026-12-30T21:00:00Z",
                 "notify": { "title": "Ayşe", "tag": "$tag", "actions": [$actions] }, "data": $data }""",
        )!!,
    )

    private val yes = Result("r-1", ok = true)
    private val no = Result("r-1", ok = false)

    @Test
    fun `every example of the page is understood and answered with yes`() = test {
        core.fresh = core.config.value
        val paths = with(WatchLink) { listOf(REFRESH, OK, ASK, ANSWER, SOS_START, SOS_END, SIREN_ANSWER, OPEN) }
        for (path in paths) for (example in WatchApp.examples(path)) {
            var result: Result? = null
            requests.handle(path, example.encodeToByteArray()) { result = it }
            assertEquals(parseJsonObject(example)?.text("requestId"), result?.requestId, path)
            assertEquals(true, result?.ok, path)
        }
        assertEquals(
            listOf(
                "fetch", "ok", "activity app",
                "send /device/checkins {\"id\":\"3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0003\",\"memberIds\":[\"m-ayse\"]} urgent until 2026-12-30T09:42:00Z",
                "activity answer", "act tok-ok-41", "activity answer", "act tok-siren-12", "activity app",
            ),
            core.done,
        )
        val id = "0d7a3c52-3a51-4c43-9a0a-6f3a5b1c0007"
        val earlier = "5f0e2b7a-6a1c-4f7e-8b1d-2c3d4e5f0001"
        assertEquals(listOf("end $earlier safe", "start sos $id at 2026-12-30T09:11:00Z", "end $id safe", "stop sound"), alert.done)
    }

    @Test
    fun `a refresh asks the server, leaves the family there and says yes`() = test {
        core.fresh = FakeCore.config(FakeCore.FAMILY.replace("Yıldız ailesi", "Aile"))
        assertEquals(yes, ask(WatchLink.REFRESH))
        assertTrue("\"Aile\"" in watches.items.getValue(WatchLink.SUMMARY).decodeToString())
    }

    @Test
    fun `a refresh without internet says no, and the watch still gets what there is`() = test {
        assertEquals(no, ask(WatchLink.REFRESH))
        assertTrue("\"Yıldız ailesi\"" in watches.items.getValue(WatchLink.SUMMARY).decodeToString())
    }

    @Test
    fun `I am OK goes to the family`() = test {
        assertEquals(yes, ask(WatchLink.OK))
        core.server = Delivery.Refused(403, "forbidden", "Bu ailede değilsin.")
        assertEquals(Result("r-1", false, "Bu ailede değilsin."), ask(WatchLink.OK))
        core.server = Delivery.Expired
        assertEquals(no, ask(WatchLink.OK))
        assertEquals(listOf("ok", "ok", "ok"), core.done)
    }

    @Test
    fun `without internet the watch learns that it will be sent later`() = test {
        core.server = Delivery.Waiting
        assertEquals(Result("r-1", true, offline), ask(WatchLink.OK))
        assertEquals(3_000, testScheduler.currentTime)
    }

    @Test
    fun `how are you asks one person, and a message that comes twice asks once`() = test {
        assertEquals(yes, ask(WatchLink.ASK, """, "memberId": "m-ayse""""))
        assertEquals(
            listOf("""send /device/checkins {"id":"r-1","memberIds":["m-ayse"]} urgent until 2026-12-30T09:42:00Z"""),
            core.done,
        )
        core.server = Delivery.Waiting
        assertEquals(Result("r-1", true, offline), ask(WatchLink.ASK, """, "memberId": "m-ayse""""))
        assertEquals(no, ask(WatchLink.ASK))
    }

    @Test
    fun `an answer goes to the server and ends the question on the phone`() = test {
        arrive("checkin.ask", "checkin:c-41", """{ "okToken": "tok-ok-41", "helpToken": "tok-help-41" }""")
        assertEquals(yes, ask(WatchLink.ANSWER, """, "token": "tok-ok-41""""))
        assertEquals(listOf("act tok-ok-41"), core.done)
        assertEquals(listOf("checkin:c-41"), core.notifier.cancelled)
        // Another alert may be ringing for somebody else.
        assertEquals(emptyList(), alert.done)
    }

    @Test
    fun `only a touch is a sign of life, and nothing the watch does by itself`() = test {
        val touch = """, "touchedAt": "2026-12-30T09:11:30Z""""
        val messages = mapOf(
            WatchLink.ASK to """, "memberId": "m-ayse"""", WatchLink.ANSWER to """, "token": "tok-ok-41"""", WatchLink.SIREN_ANSWER to """, "token": "tok-siren"""",
            WatchLink.OPEN to """, "link": "fambrella://home"""",
        )
        for ((path, message) in messages) {
            core.done.clear()
            assertEquals(true, ask(path, message)?.ok, path)
            assertTrue(core.done.none { "activity" in it }, "$path without a touch: ${core.done}")
            assertEquals(true, ask(path, message + touch)?.ok, path)
            assertEquals(if (path in setOf(WatchLink.ASK, WatchLink.OPEN)) 1 else 0, core.done.count { it == "activity app" }, path)
            assertEquals(1, core.done.count { "activity" in it }, path)
            assertEquals("2026-12-30T09:11:30Z", core.activeAt.toString())
        }
        core.done.clear()
        core.fresh = core.config.value
        ask(WatchLink.REFRESH, touch)
        // That an alert was on the glass says nothing about the wearer, also when this phone has forgotten the alert.
        ask(WatchLink.ANSWER, """, "token": "tok-seen-of-an-old-alert"""")
        ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "sos"""")
        ask(WatchLink.SOS_END, """, "id": "w-1", "reason": "safe"""")
        assertTrue(core.done.none { "activity" in it }, "${core.done}")
    }

    @Test
    fun `a watch whose clock is ahead hides nobody who does not move`() = test {
        ask(WatchLink.OPEN, """, "link": "fambrella://home", "touchedAt": "2026-12-31T09:00:00Z"""")
        assertEquals(START, core.activeAt)
    }

    @Test
    fun `an answer to the question in the summary can wait for the internet`() = test {
        core.server = Delivery.Waiting
        assertEquals(Result("r-1", true, offline), ask(WatchLink.ANSWER, """, "token": "tok-ok-41""""))
        assertEquals(Result("r-1", true, offline), ask(WatchLink.ANSWER, """, "token": "tok-dose-3""""))
    }

    @Test
    fun `the watch hears no when nobody here knows what could not be sent, because it may have been a call for help`() = test {
        core.server = Delivery.Waiting
        assertEquals(no, ask(WatchLink.ANSWER, """, "token": "tok-of-an-older-question""""))
        assertEquals(no, ask(WatchLink.ANSWER))
    }

    @Test
    fun `I need help that reaches the server starts no SOS`() = test {
        core.server = Delivery.Delivered(buildJsonObject {})
        assertEquals(yes, ask(WatchLink.ANSWER, """, "token": "tok-help-41""""))
        assertEquals("act tok-help-41 help", core.done.last())
        assertEquals(emptyList(), alert.done)
    }

    @Test
    fun `I need help that does not get through becomes the SOS that the watch would start`() = test {
        for (end in listOf(Delivery.Waiting, Delivery.Refused(410, "gone", null))) {
            alert.sos.value = null
            alert.done.clear()
            core.storage.files.clear()
            requests = Requests(context, core, SummaryPost(context, core, watches, core.clock(), health = true), alerts, WatchSos(core), Opener(context, core), core.clock())
            core.server = end
            assertEquals(yes, ask(WatchLink.ANSWER, """, "token": "tok-help-41""""), "$end")
            assertEquals(listOf("start sos ${helpSosId("tok-help-41")}"), alert.done)
            // The answer got lost on its way to the wrist.
            assertEquals(yes, ask(WatchLink.SOS_START, """, "id": "${helpSosId("tok-help-41")}", "kind": "sos""""))
            assertEquals(1, alert.done.size)
        }
    }

    @Test
    fun `the help button of an alert calls for help, too`() = test {
        val button = """{ "id": "help", "label": "Yardım lazım", "kind": "server", "token": "tok-button" }"""
        arrive("timer.due", "timer:t-5", """{ "okToken": "tok-timer-5" }""", button)
        core.server = Delivery.Waiting
        assertEquals(yes, ask(WatchLink.ANSWER, """, "token": "tok-button""""))
        assertEquals(listOf("start sos ${helpSosId("tok-button")}"), alert.done)
    }

    @Test
    fun `where nobody can call for help the watch hears it`() = test {
        core.ports.alert = null
        core.server = Delivery.Waiting
        assertEquals(no, ask(WatchLink.ANSWER, """, "token": "tok-help-41""""))
        assertEquals(no, ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "sos""""))
    }

    @Test
    fun `whoever is on the way silences the phone but keeps the card of the SOS`() = test {
        arrive("sos.start", "sos:s-9", """{ "comingToken": "tok-coming-9", "seenToken": "tok-seen-9" }""")
        assertEquals(yes, ask(WatchLink.ANSWER, """, "token": "tok-seen-9""""))
        // A sleeve that touches the glass is not an answer.
        assertEquals(listOf("act tok-seen-9"), core.done)
        assertEquals(emptyList(), alert.done)
        assertEquals(yes, ask(WatchLink.ANSWER, """, "token": "tok-coming-9""""))
        assertEquals(listOf("stop sound"), alert.done)
        assertEquals(emptyList(), core.notifier.cancelled)
    }

    @Test
    fun `I am here stops the siren on the phone at once, also without internet`() = test {
        arrive("siren.start", "siren:12", """{ "answerToken": "tok-siren-12" }""")
        core.server = Delivery.Waiting
        assertEquals(Result("r-1", true, offline), ask(WatchLink.SIREN_ANSWER, """, "token": "tok-siren-12""""))
        assertEquals(listOf("siren:12"), core.notifier.cancelled)
        // One that is not known here rings all the same.
        assertEquals(Result("r-1", true, offline), ask(WatchLink.SIREN_ANSWER, """, "token": "tok-siren-13""""))
        assertEquals(listOf("stop sound"), alert.done)
    }

    @Test
    fun `an SOS starts and ends on the phone`() = test {
        assertEquals(yes, ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "silent", "at": "2026-12-30T09:11:00Z""""))
        assertEquals(SosKind.Silent, alert.sos.value?.kind)
        assertEquals(yes, ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "sos", "at": "2026-12-30T09:11:30Z""""))
        assertEquals(yes, ask(WatchLink.SOS_END, """, "id": "w-1", "reason": "mistake""""))
        assertEquals(yes, ask(WatchLink.SOS_END, """, "id": "never-heard-of", "reason": "safe""""))
        assertEquals(
            listOf("start silent w-1 at 2026-12-30T09:11:00Z", "start sos w-1 at 2026-12-30T09:11:30Z", "end w-1 mistake", "end never-heard-of safe"),
            alert.done,
        )
    }

    @Test
    fun `a new call is not part of one that the person has ended out of reach of the phone`() = test {
        ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "sos"""")
        assertEquals(yes, ask(WatchLink.SOS_START, """, "id": "w-2", "kind": "sos", "ended": ["w-1", "w-0"]"""))
        assertEquals("w-2", alert.sos.value?.id)
        // The end comes once more by itself, with its reason, and does not touch the new one.
        assertEquals(yes, ask(WatchLink.SOS_END, """, "id": "w-1", "reason": "mistake""""))
        assertEquals("w-2", alert.sos.value?.id)
        assertEquals(listOf("start sos w-1", "end w-1 safe", "end w-0 safe", "start sos w-2", "end w-1 mistake"), alert.done)
    }

    @Test
    fun `a wrong clock does not change when somebody called for help`() = test {
        requests = Requests(context, core, SummaryPost(context, core, watches, core.clock(), health = true), alerts, WatchSos(core), Opener(context, core), core.clock(Duration.ofHours(3)))
        ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "sos", "at": "2026-12-30T12:11:00Z"""")
        assertEquals(listOf("start sos w-1 at 2026-12-30T09:11:00Z"), alert.done)
    }

    @Test
    fun `a call for help is understood whatever else it says, or does not say`() = test {
        assertEquals(yes, ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "something new", "at": 5"""))
        assertEquals(listOf("start sos w-1"), alert.done)
        requests.handle(WatchLink.SOS_START, """{ "id": "w-2", "kind": "sos" }""".encodeToByteArray()) { error("there is no request to answer") }
        assertEquals(2, alert.done.size)
    }

    @Test
    fun `a call for help does not wait until everything is read`() = test {
        val waiting = object : online.fambrella.core.FbCoreApi by core {
            override suspend fun awaitReady() = awaitCancellation()
        }
        core.session.value = null
        requests = Requests(context, waiting, SummaryPost(context, waiting, watches, core.clock(), health = true), alerts, WatchSos(waiting), Opener(context, waiting), core.clock())
        assertEquals(yes, ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "sos""""))
        assertEquals(listOf("start sos w-1"), alert.done)
        assertEquals(2_000, testScheduler.currentTime)
    }

    @Test
    fun `with nobody signed in the watch says where to go`() = test {
        core.session.value = null
        // In the language of the phone, because there is no other.
        val signIn = Result("r-1", false, "Sign in on your phone first")
        for (path in listOf(WatchLink.OK, WatchLink.ASK, WatchLink.ANSWER, WatchLink.SIREN_ANSWER, WatchLink.SOS_START)) {
            assertEquals(signIn, ask(path, """, "id": "w-1", "memberId": "m", "token": "t", "kind": "sos""""), path)
        }
        assertEquals(emptyList(), core.done)
        // One that is still running goes on by text message, and can be made loud and ended.
        alert.startSos(SosKind.Silent, id = "p-1")
        assertEquals(yes, ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "sos""""))
        assertEquals(yes, ask(WatchLink.SOS_END, """, "id": "w-1", "reason": "safe""""))
        assertEquals("end p-1 safe", alert.done.last())
    }

    @Test
    fun `while Fambrella is off nobody hears an I am OK, but an SOS and the answers to those of others go on`() = test {
        core.config.value = FakeCore.off()
        val off = Result("r-1", false, "Fambrella kapalı")
        assertEquals(off, ask(WatchLink.OK))
        assertEquals(off, ask(WatchLink.ASK, """, "memberId": "m-ayse""""))
        assertEquals(emptyList(), core.done)
        arrive("sos.start", "sos:s-1", """{ "sosId": "s-1", "comingToken": "tok-coming", "seenToken": "tok-seen" }""")
        assertEquals(yes, ask(WatchLink.ANSWER, """, "token": "tok-coming""""))
        assertEquals(yes, ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "sos""""))
        assertEquals("w-1", alert.sos.value?.id)
        assertTrue("fetch" !in core.done)
    }

    @Test
    fun `where nobody would hear of an SOS the watch says so, unless somebody has just paid`() = test {
        core.paused.value = true
        core.config.value = FakeCore.off(alarms = false)
        val call = """, "id": "w-1", "kind": "sos""""
        val closed = Result("r-1", false, "SOS çalışmaz. Acil durumda 110 numarasını ara")
        assertEquals(closed, ask(WatchLink.SOS_START, call))
        assertEquals(listOf("fetch"), core.done)
        assertEquals(emptyList(), alert.done)
        core.fresh = FakeCore.config(FakeCore.FAMILY)
        assertEquals(yes, ask(WatchLink.SOS_START, call))
        assertEquals("w-1", alert.sos.value?.id)
        // One that runs goes on, whatever happens to the licence, and can still become loud.
        core.fresh = null
        core.config.value = FakeCore.off(alarms = false)
        assertEquals(yes, ask(WatchLink.SOS_START, call))
        assertEquals(yes, ask(WatchLink.SOS_END, """, "id": "w-1", "reason": "safe""""))
    }

    @Test
    fun `a server that does not answer does not hold up the way to the emergency number`() = test {
        val slow = object : online.fambrella.core.FbCoreApi by core {
            override suspend fun fetchConfig() = awaitCancellation()
        }
        core.config.value = FakeCore.off(alarms = false)
        requests = Requests(context, slow, SummaryPost(context, slow, watches, core.clock(), health = true), alerts, WatchSos(slow), Opener(context, slow), core.clock())
        assertEquals(false, ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "sos"""")?.ok)
        assertEquals(2_500, testScheduler.currentTime)
    }

    @Test
    fun `calling from the phone offers the dialler with the name of the person`() = test {
        assertEquals(Result("r-1", true, "Telefonundaki bildirime dokun"), ask(WatchLink.OPEN, """, "link": "tel:+905550000001""""))
        val shown = shadowOf(core.notifier.posted.getValue("wear:open"))
        assertEquals("Aramak için dokun", shown.contentTitle)
        assertEquals("Ayşe", shown.contentText)
        val dial = shadowOf(core.notifier.posted.getValue("wear:open").contentIntent).savedIntent
        assertEquals("android.intent.action.DIAL tel +905550000001", "${dial.action} ${dial.scheme} ${dial.data?.schemeSpecificPart}")
    }

    @Test
    fun `a number without a name is shown as it is, and nothing but a number is dialled`() = test {
        ask(WatchLink.OPEN, """, "link": "tel:+90 (555) 000-00.09;ext=*21*1#"""")
        assertEquals("+905550000009", shadowOf(core.notifier.posted.getValue("wear:open")).contentText)
        assertEquals(no, ask(WatchLink.OPEN, """, "link": "tel:*#""""))
    }

    @Test
    fun `a screen of the app waits for a tap, unless the app is open already`() = test {
        assertEquals(Result("r-1", true, "Telefonundaki bildirime dokun"), ask(WatchLink.OPEN, """, "link": "/sos/s-9""""))
        val shown = core.notifier.posted.getValue("wear:open")
        assertEquals("Açmak için dokun", shadowOf(shown).contentTitle)
        assertEquals("Saatinden istedin", shadowOf(shown).contentText)
        core.notifier.posted.clear()
        core.appVisible.value = true
        assertEquals(yes, ask(WatchLink.OPEN, """, "link": "fambrella://member/m-ayse""""))
        assertTrue(core.notifier.posted.isEmpty())
        assertEquals("fambrella:/fambrella://member/m-ayse?family=f-1", shadowOf(context).nextStartedActivity.dataString)
        ask(WatchLink.OPEN, """, "link": "/sos/s-9?family=f-2"""")
        assertEquals("fambrella://sos/s-9?family=f-2", shadowOf(context).nextStartedActivity.dataString, "the server knows better")
    }

    @Test
    fun `nothing else is opened, and without notifications the answer is no`() = test {
        for (link in listOf("https://www.example.com", "intent:#Intent;end", "file:///sdcard/a", "")) {
            assertEquals(no, ask(WatchLink.OPEN, """, "link": "$link""""), link)
        }
        core.notifier.allowed = false
        assertEquals(no, ask(WatchLink.OPEN, """, "link": "/home""""))
    }

    @Test
    fun `a fault here still gets the watch an answer, and what is none of ours gets none`() = test {
        core.ports.alert = object : online.fambrella.core.AlertPort by alert {
            override fun startSos(kind: SosKind, note: String?, id: String, at: java.time.Instant?): String = error("broken")
        }
        assertEquals(no, ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "sos""""))
        assertNull(ask("/something/new"))
        requests.handle(WatchLink.OK, "no JSON".encodeToByteArray()) { error("not expected") }
    }

    @Test
    fun `signed out and in again nothing is mixed up`() = test {
        core.session.value = null
        assertEquals(false, ask(WatchLink.OK)?.ok)
        core.session.value = DeviceSession("https://api.example.com", "d-2", "token", "de")
        core.server = Delivery.Waiting
        assertEquals("Wird gesendet, sobald dein Handy online ist.", ask(WatchLink.OK)?.message)
    }
}
