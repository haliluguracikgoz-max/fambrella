package online.fambrella.wear

import android.app.Application
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.buildJsonObject
import online.fambrella.core.Delivery
import online.fambrella.core.DeviceSession
import online.fambrella.core.Envelope
import online.fambrella.core.FbCoreApi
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
        requests = requests(core)
        block()
    }

    private fun requests(core: FbCoreApi, clock: WatchClock = core.clock()) =
        Requests(context, core, SummaryPost(context, core, watches, core.clock(), health = true), alerts, WatchSos(core), WatchOk(core, clock), Opener(context, core), clock)

    /** Somebody presses something on their watch. */
    private suspend fun tap(path: String, message: String = "", at: Instant = core.now()) = ask(path, """$message, "touchedAt": "$at"""")

    /** A message from the watch, with nobody touching it. */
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
                "fetch",
                "send /device/ok {\"at\":\"2026-12-30T09:12:00.000Z\"} urgent in place of others until 2026-12-31T09:12:00Z",
                "send /device/checkins {\"id\":\"3f0c6f0e-6a55-4c1f-8f0e-0b7c8f1d0003\",\"memberIds\":[\"m-ayse\"]} urgent until 2026-12-30T09:42:00Z",
                "act tok-ok-41", "act tok-siren-12",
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

    // ---------------------------------------------------------------- "I'm OK"

    private fun said(at: String, until: String, instead: Boolean = true) =
        "send /device/ok {\"at\":\"$at\"} urgent${if (instead) " in place of others" else ""} until $until"

    @Test
    fun `I am OK goes to the family with the time at which somebody pressed it`() = test {
        assertEquals(yes, tap(WatchLink.OK, at = START.minusSeconds(20)))
        assertEquals(listOf(said("2026-12-30T09:11:40.000Z", until = "2026-12-31T09:11:40Z")), core.done)
        core.server = Delivery.Refused(403, "forbidden", "Bu ailede değilsin.")
        assertEquals(Result("r-1", false, "Bu ailede değilsin."), tap(WatchLink.OK, at = START.minusSeconds(10)))
        core.server = Delivery.Expired
        assertEquals(no, tap(WatchLink.OK))
        assertEquals(listOf("answer 2026-12-30T09:11:40Z", "answer 2026-12-30T09:11:50Z", "answer $START"), core.used)
    }

    @Test
    fun `an I am OK that nobody has pressed goes nowhere`() = test {
        assertEquals(no, ask(WatchLink.OK))
        assertEquals(no, ask(WatchLink.OK, """, "touchedAt": null"""))
        assertEquals(no, ask(WatchLink.OK, """, "touchedAt": "just now""""))
        assertEquals(emptyList(), core.done + core.used)
    }

    @Test
    fun `without internet the watch learns that it will be sent later`() = test {
        core.server = Delivery.Waiting
        assertEquals(Result("r-1", true, offline), tap(WatchLink.OK))
        assertEquals(3_000, testScheduler.currentTime)
    }

    @Test
    fun `the same press is sent once, however often it comes`() = test {
        core.server = Delivery.Waiting
        repeat(2) { assertEquals(Result("r-1", true, offline), tap(WatchLink.OK, at = START)) }
        core.server = Delivery.Delivered(null)
        assertEquals(yes, tap(WatchLink.OK, at = START))
        assertEquals(1, core.done.size)
        // Whoever presses again is heard again.
        assertEquals(yes, tap(WatchLink.OK, at = START.plusSeconds(5)))
        assertEquals(2, core.done.size)
    }

    @Test
    fun `after a restart the same press is still the same for the server, also when it lay ahead`() = test {
        for ((at, sent) in mapOf(START.plusSeconds(20) to "2026-12-30T09:12:00.000Z", START.minusSeconds(30) to "2026-12-30T09:11:30.000Z")) {
            core.storage.files.clear()
            requests = requests(core)
            assertEquals(yes, tap(WatchLink.OK, at = at))
            delay(5_000)
            requests = requests(core)
            assertEquals(yes, tap(WatchLink.OK, at = at))
            assertEquals(listOf(said(sent, until = Instant.parse(sent).plus(Duration.ofDays(1)).toString())), core.done.takeLast(2).distinct())
        }
    }

    @Test
    fun `one that comes after a newer one says nothing new`() = test {
        tap(WatchLink.OK, at = START.minusSeconds(5))
        assertEquals(yes, tap(WatchLink.OK, at = START.minusSeconds(40)))
        assertEquals(1, core.done.size)
        // The same after a restart: at most what was said last is said again, and the server knows it.
        requests = requests(core)
        assertEquals(yes, tap(WatchLink.OK, at = START.minusSeconds(40)))
        assertEquals(1, core.done.distinct().size)
    }

    @Test
    fun `one that comes late keeps its time, takes the place of nothing newer, and is dropped after a day`() = test {
        assertEquals(yes, tap(WatchLink.OK, at = START.minus(Duration.ofHours(23))))
        assertEquals(listOf(said("2026-12-29T10:12:00.000Z", until = "2026-12-30T10:12:00Z", instead = false)), core.done)
        requests = requests(core.also { it.storage.files.clear() })
        assertEquals(no, tap(WatchLink.OK, at = START.minus(Duration.ofHours(25))))
        assertEquals(1, core.done.size)
    }

    @Test
    fun `a watch whose clock is wrong counts as now at the latest, and later presses are not lost`() = test {
        tap(WatchLink.OK, at = START.plus(Duration.ofHours(5)))
        delay(1_000)
        tap(WatchLink.OK)
        assertEquals(listOf("2026-12-30T09:12:00.000Z", "2026-12-30T09:12:01.000Z"), core.done.map { it.substringAfter("at\":\"").substringBefore('"') })
    }

    @Test
    fun `a wrong clock of the phone does not change when it was pressed`() = test {
        requests = requests(core, core.clock(Duration.ofHours(3)))
        tap(WatchLink.OK, at = START.plus(Duration.ofHours(3)).minusSeconds(10))
        assertEquals(listOf(said("2026-12-30T09:11:50.000Z", until = "2026-12-31T09:11:50Z")), core.done)
    }

    @Test
    fun `what cannot be kept is sent all the same`() = test {
        core.storage.broken = true
        assertEquals(yes, tap(WatchLink.OK))
        assertEquals(1, core.done.size)
    }

    // ---------------------------------------------------------------- questions and answers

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
        assertEquals(yes, tap(WatchLink.ANSWER, """, "token": "tok-ok-41""""))
        assertEquals(listOf("act tok-ok-41"), core.done)
        assertEquals(listOf("checkin:c-41"), core.notifier.cancelled)
        // Another alert may be ringing for somebody else.
        assertEquals(emptyList(), alert.done)
    }

    @Test
    fun `only a touch is a sign of life, and nothing the watch does by itself`() = test {
        core.fresh = core.config.value
        val messages = mapOf(
            WatchLink.REFRESH to "", WatchLink.OK to "", WatchLink.ASK to """, "memberId": "m-ayse"""", WatchLink.ANSWER to """, "token": "tok-ok-41"""",
            WatchLink.SIREN_ANSWER to """, "token": "tok-siren"""", WatchLink.OPEN to """, "link": "fambrella://home"""",
            WatchLink.SOS_START to """, "id": "w-1", "kind": "sos"""", WatchLink.SOS_END to """, "id": "w-1", "reason": "safe"""",
        )
        for ((path, message) in messages) ask(path, message)
        // That an alert was on the glass says nothing about the wearer, also when this phone has forgotten the alert.
        ask(WatchLink.ANSWER, """, "token": "tok-seen-of-an-old-alert"""")
        assertEquals(emptyList(), core.used)
        val at = START.minusSeconds(30)
        for ((path, message) in messages) tap(path, message, at)
        assertEquals(listOf("answer $at", "app $at", "answer $at", "answer $at", "app $at"), core.used)
    }

    @Test
    fun `an answer that nobody has touched ends no question and stops no siren, but help is never refused`() = test {
        arrive("checkin.ask", "checkin:c-41", """{ "okToken": "tok-ok-41", "helpToken": "tok-help-41" }""")
        arrive("siren.start", "siren:12", """{ "answerToken": "tok-siren-12", "seenToken": "tok-seen-12" }""")
        for (token in listOf("tok-ok-41", "tok-dose-3")) assertEquals(no, ask(WatchLink.ANSWER, """, "token": "$token""""), token)
        for (token in listOf("tok-siren-12", "tok-siren-13")) assertEquals(no, ask(WatchLink.SIREN_ANSWER, """, "token": "$token""""), token)
        assertEquals(emptyList(), core.done + core.notifier.cancelled + alert.done)
        assertEquals(yes, ask(WatchLink.ANSWER, """, "token": "tok-seen-12""""))
        core.server = Delivery.Delivered(buildJsonObject {})
        assertEquals(yes, ask(WatchLink.ANSWER, """, "token": "tok-help-41""""))
        assertEquals(listOf("act tok-seen-12", "act tok-help-41 help"), core.done)
    }

    @Test
    fun `a watch whose clock is ahead hides nobody who does not move`() = test {
        tap(WatchLink.OPEN, """, "link": "fambrella://home"""", at = START.plus(Duration.ofDays(1)))
        assertEquals(listOf("app $START"), core.used)
    }

    @Test
    fun `an answer to the question in the summary can wait for the internet`() = test {
        core.server = Delivery.Waiting
        assertEquals(Result("r-1", true, offline), tap(WatchLink.ANSWER, """, "token": "tok-ok-41""""))
        assertEquals(Result("r-1", true, offline), tap(WatchLink.ANSWER, """, "token": "tok-dose-3""""))
    }

    @Test
    fun `a medicine is only taken when the server counts it, and otherwise the wrist says what the phone would say`() = test {
        val take = """, "token": "tok-dose-3""""
        val early = "Bu dozun saati 21:00, o yüzden işaretlemedik. Zamanı gelince hatırlatacağız."
        fun says(message: String, more: String = "") = Delivery.Delivered(parseJsonObject("""{ "ok": true, "message": "$message"$more }"""))
        core.server = says(early, """, "counted": false""")
        assertEquals(Result("r-1", false, early), tap(WatchLink.ANSWER, take))
        // Two medicines on one button, and one of them had been taken before.
        val half = "Tansiyon ilacı: Bu dozu zaten alındı olarak işaretledin, saat 08:02."
        core.server = says(half, """, "counted": true""")
        assertEquals(Result("r-1", true, half), tap(WatchLink.ANSWER, take))
        // A server that does not know the field yet. Then the sentence stands there alone, without a word of ours.
        core.server = says(early)
        assertEquals(Result("r-1", true, early), tap(WatchLink.ANSWER, take))
        core.server = Delivery.Delivered(parseJsonObject("""{ "ok": true }"""))
        assertEquals(Result("r-1", true), tap(WatchLink.ANSWER, take))
        core.server = Delivery.Waiting
        assertEquals(Result("r-1", true, offline), tap(WatchLink.ANSWER, take))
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
            requests = requests(core)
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
        assertEquals(yes, tap(WatchLink.ANSWER, """, "token": "tok-coming-9""""))
        assertEquals(listOf("stop sound"), alert.done)
        assertEquals(emptyList(), core.notifier.cancelled)
    }

    @Test
    fun `I am here stops the siren on the phone at once, also without internet`() = test {
        arrive("siren.start", "siren:12", """{ "answerToken": "tok-siren-12" }""")
        core.server = Delivery.Waiting
        assertEquals(Result("r-1", true, offline), tap(WatchLink.SIREN_ANSWER, """, "token": "tok-siren-12""""))
        assertEquals(listOf("siren:12"), core.notifier.cancelled)
        // One that is not known here rings all the same.
        assertEquals(Result("r-1", true, offline), tap(WatchLink.SIREN_ANSWER, """, "token": "tok-siren-13""""))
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
        requests = requests(core, core.clock(Duration.ofHours(3)))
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
        requests = requests(waiting)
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
        assertEquals(yes, tap(WatchLink.ANSWER, """, "token": "tok-coming""""))
        assertEquals(yes, ask(WatchLink.SOS_START, """, "id": "w-1", "kind": "sos""""))
        assertEquals("w-1", alert.sos.value?.id)
        assertTrue("fetch" !in core.done)
    }

    @Test
    fun `where nobody would hear of an SOS the watch says so, unless somebody has just paid`() = test {
        core.looksPaused.value = true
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
        requests = requests(slow)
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
        assertEquals("Wird gesendet, sobald dein Handy online ist.", tap(WatchLink.OK)?.message)
    }
}
