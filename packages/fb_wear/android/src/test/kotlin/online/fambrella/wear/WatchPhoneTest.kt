package online.fambrella.wear

import android.app.Application
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.job
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import online.fambrella.core.Delivery
import online.fambrella.core.DeviceConfig
import online.fambrella.core.DeviceSession
import online.fambrella.core.Envelope
import online.fambrella.core.Face
import online.fambrella.core.Faces
import online.fambrella.core.FbCoreApi
import online.fambrella.core.LinkState
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.watchlink.MemberState
import online.fambrella.watchlink.SosKind as WatchSosKind
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.WatchLink
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [37])
class WatchPhoneTest {
    private val context: Application = RuntimeEnvironment.getApplication()
    private val watches = FakeWatches()
    private val alert = FakeAlert()
    private lateinit var core: FakeCore

    @After
    fun after() = Dispatchers.resetMain()

    private fun test(block: suspend TestScope.() -> Unit) = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        core = FakeCore(process(), context) { START.plusMillis(currentTime) }.also { it.ports.alert = alert }
        block()
    }

    private lateinit var life: Job

    private fun TestScope.process(): CoroutineScope {
        life = Job(backgroundScope.coroutineContext.job)
        return CoroutineScope(backgroundScope.coroutineContext + life)
    }

    /** Android has ended the process and starts it again. */
    private fun TestScope.restart() {
        life.cancel()
        runCurrent()
        core = core.restarted(process())
        phone()
    }

    /** How far the clock of this phone is ahead. */
    private var ahead = Duration.ZERO

    private fun TestScope.phone(core: FbCoreApi = this@WatchPhoneTest.core) =
        WatchPhone(context, core, watches, WatchClock(core) { core.now().plus(ahead) }, health = true, line = StandardTestDispatcher(testScheduler)) { it() }.also {
            it.start()
            settle()
        }

    private fun TestScope.settle() {
        advanceTimeBy(1_000)
        runCurrent()
    }

    private val summary: Summary? get() = watches.items[WatchLink.SUMMARY]?.let { WatchLink.decode<Summary>(it) }

    private fun writes() = watches.written.count { it == WatchLink.SUMMARY }.also { watches.written.clear() }

    private fun envelope(id: String, type: String, tag: String, data: String = "{}") = Envelope.parse(
        """{ "id": "$id", "type": "$type", "priority": "critical", "at": "$START", "expiresAt": "2026-12-30T21:00:00Z",
             "notify": { "title": "A", "tag": "$tag" }, "data": $data }""",
    )!!

    private fun message(id: String, more: String = "") = """{ "requestId": "$id"$more }""".encodeToByteArray()

    @Test
    fun `the family lies on the watch as soon as the phone runs, and once`() = test {
        phone()
        assertEquals("Yıldız ailesi", summary?.familyName)
        assertEquals("110", summary?.emergencyNumber)
        assertEquals("tr", summary?.lang)
        assertEquals(1, writes())
    }

    @Test
    fun `without a watch nothing is written, and one that gets our app has everything at once`() = test {
        watches.mine = emptyList()
        val phone = phone()
        core.looksPaused.value = true
        settle()
        assertEquals(0, writes())
        watches.mine = listOf(Watch("w1", inReach = true))
        phone.changed()
        settle()
        assertEquals(1, writes())
        assertEquals(MemberState.PAUSED, summary?.members?.last()?.state)
    }

    @Test
    fun `a watch that Google's services do not know yet right after a restart is found a little later`() = test {
        watches.mine = emptyList()
        phone()
        watches.mine = listOf(Watch("w1", inReach = true))
        repeat(9) {
            advanceTimeBy(Duration.ofMinutes(1).toMillis())
            core.link.value = LinkState(connected = true, since = START, heardAt = core.now())
        }
        assertEquals(0, writes())
        advanceTimeBy(Duration.ofMinutes(1).toMillis())
        core.link.value = LinkState(connected = true, since = START, heardAt = core.now())
        settle()
        assertEquals(1, writes())
    }

    @Test
    fun `while all is quiet it is written again just often enough that the watch does not call it old`() = test {
        phone()
        writes()
        var oldest = 0L
        repeat(60) {
            advanceTimeBy(Duration.ofMinutes(2).toMillis())
            core.link.value = LinkState(connected = true, since = START, heardAt = core.now())
            runCurrent()
            oldest = maxOf(oldest, Duration.between(java.time.Instant.parse(summary!!.updatedAt), core.now()).toMinutes())
        }
        // Two hours.
        assertEquals(12, writes())
        assertTrue(oldest < 15, "$oldest minutes")
    }

    @Test
    fun `the watch reads the family by the clock of the phone, and again when somebody sets that`() = test {
        ahead = Duration.ofMinutes(45)
        phone()
        assertEquals("2026-12-30T09:57:00.000Z", summary?.updatedAt)
        assertEquals("2026-12-30T07:50:00.000Z", summary?.members?.first()?.since)
        ahead = Duration.ZERO
        writes()
        repeat(2) {
            core.link.value = LinkState(connected = true, since = START, heardAt = START.plusSeconds(it.toLong()))
            settle()
        }
        assertEquals(1, writes())
        assertEquals("2026-12-30T07:05:00.000Z", summary?.members?.first()?.since)
    }

    @Test
    fun `its age is true when the phone hears nothing any more`() = test {
        phone()
        core.link.value = LinkState(connected = false, since = START, heardAt = START)
        advanceTimeBy(Duration.ofHours(1).toMillis())
        core.looksPaused.value = true
        settle()
        assertEquals("2026-12-30T09:12:00.000Z", summary?.updatedAt)
    }

    @Test
    fun `the own SOS is there at once and gone at once`() = test {
        phone()
        alert.startSos(SosKind.Silent, id = "s-1")
        settle()
        assertEquals(WatchSosKind.SILENT, summary?.mySos?.kind)
        alert.endSos("s-1", SosEnd.Safe)
        settle()
        assertNotNull(summary)
        assertNull(summary?.mySos)
    }

    @Test
    fun `when the licence ends the family goes from the watch, and it is back after paying`() = test {
        core.faces = Album(mapOf("https://example.com/1" to Color.RED))
        core.config.value = withPhoto("https://example.com/1")
        phone()
        val before = summary
        core.config.value = FakeCore.off()
        settle()
        assertEquals(setOf("/summary"), watches.items.keys)
        assertEquals(listOf(true, true, true), summary?.run { listOf(signedIn, off, alarms) })
        assertEquals(emptyList(), summary?.members)
        assertNull(summary?.question)
        // What a server still says about the family does not count then.
        core.config.value = FakeCore.config(FakeCore.FAMILY.replaceFirst("{", """{ "off": true,"""))
        settle()
        assertEquals(emptyList(), summary?.members)
        core.looksPaused.value = true
        core.config.value = FakeCore.off(alarms = false)
        settle()
        assertEquals(listOf(true, true, false), summary?.run { listOf(signedIn, off, alarms) })
        core.looksPaused.value = false
        core.config.value = withPhoto("https://example.com/1")
        settle()
        assertEquals(before, summary)
        assertEquals(setOf("/summary", "/avatar/m-ayse"), watches.items.keys)
    }

    @Test
    fun `whoever signs out during their own SOS keeps that on the watch, and nothing else`() = test {
        phone()
        alert.startSos(SosKind.Sos, id = "s-1")
        settle()
        // The names of others go at once, whatever else changes later.
        core.leaving.value = true
        settle()
        assertEquals(false, summary?.signedIn)
        core.leave()
        settle()
        assertEquals(false, summary?.signedIn)
        assertEquals(emptyList(), summary?.members)
        assertEquals("s-1", summary?.mySos?.sosId)
    }

    @Test
    fun `whoever signs out during their own SOS leaves no alert of others behind, not even for a watch that was away`() = test {
        phone()
        alert.startSos(SosKind.Silent, id = "s-1")
        core.envelopes.emit(envelope("e-1", "siren.start", "siren:12"))
        settle()
        assertTrue("wear-alerts" in core.storage.files.keys)
        core.leave()
        settle()
        assertFalse("wear-alerts" in core.storage.files.keys)
        alert.endSos("s-1", SosEnd.Safe)
        settle()
        assertEquals(emptyList(), watches.heard())
    }

    @Test
    fun `a stopped protection looks stopped and as old as before during an own silent SOS, after it, and after a restart`() = test {
        core.looksPaused.value = true
        core.link.value = LinkState(connected = false, since = START, heardAt = START)
        val phone = phone()
        val before = assertNotNull(summary)
        assertEquals(MemberState.PAUSED, before.members.last().state)
        delay(Duration.ofHours(2).toMillis())
        alert.startSos(SosKind.Silent, id = "s-1", at = core.now())
        core.link.value = LinkState(connected = true, since = core.now(), heardAt = core.now())
        core.config.value = FakeCore.config(FakeCore.FAMILY.replace("\"Ev\"", "\"Park\"").replace("09:09:20", "11:11:50"))
        settle()
        assertEquals(WatchSosKind.SILENT, summary?.mySos?.kind)
        assertEquals(before, summary?.copy(mySos = null))
        // Somebody turns their wrist and the watch asks: what it gets must not have become younger by that.
        core.fresh = core.config.value
        phone.received("w1", WatchLink.REFRESH, message("r-1"))
        settle()
        assertEquals(before, summary?.copy(mySos = null))
        restart()
        assertEquals(before, summary?.copy(mySos = null))
        alert.endSos("s-1", SosEnd.Safe)
        settle()
        assertEquals(before, summary)
    }

    @Test
    fun `who stops the protection during an own silent SOS sees that on the watch at once, and nothing when it is over`() = test {
        phone()
        alert.startSos(SosKind.Silent, id = "s-1", at = core.now())
        settle()
        core.looksPaused.value = true
        settle()
        val stopped = assertNotNull(summary)
        assertEquals(MemberState.PAUSED, stopped.members.last().state)
        core.link.value = LinkState(connected = true, since = core.now(), heardAt = core.now())
        core.config.value = FakeCore.config(FakeCore.FAMILY.replace("\"Ev\"", "\"Park\"").replace("09:09:20", "11:11:50"))
        settle()
        assertEquals(stopped, summary)
        alert.endSos("s-1", SosEnd.Safe)
        settle()
        assertEquals(stopped.copy(mySos = null), summary)
    }

    @Test
    fun `of a silent SOS of somebody else the watch only learns whom it must not call`() = test {
        core.config.value = FakeCore.config(FakeCore.FAMILY.replace("\"unreachable\"", "\"paused\""))
        phone()
        val before = assertNotNull(summary)
        fun can(kind: String) = FakeCore.config(
            FakeCore.FAMILY.replace("\"unreachable\"", "\"sos\"").replace("\"placeName\": null", "\"placeName\": \"Park\"").replace("08:20:00", "09:12:00")
                .replace("\"sos\": []", """"sos": [{ "sosId": "s-9", "memberId": "m-can", "name": "Can", "kind": "$kind", "startedAt": "2026-12-30T09:12:00Z" }]"""),
        )
        core.config.value = can("silent")
        settle()
        assertEquals(before.members, summary?.members)
        assertEquals(WatchSosKind.SILENT, summary?.sos?.single()?.kind)
        restart()
        assertEquals(before.members, summary?.members)
        core.config.value = can("sos")
        settle()
        assertEquals(MemberState.SOS, summary?.members?.last()?.state)
        assertEquals("Park", summary?.members?.last()?.placeName)
    }

    @Test
    fun `a watch that comes back, an alert, a fetch and time that goes by are no sign of life`() = test {
        core.fresh = core.config.value
        val phone = phone()
        core.envelopes.emit(envelope("e-1", "siren.start", "siren:1"))
        phone.changed()
        phone.received("w1", WatchLink.REFRESH, """{ "requestId": "r-1" }""".encodeToByteArray())
        core.link.value = LinkState(connected = false, since = core.now(), heardAt = core.now())
        settle()
        core.link.value = LinkState(connected = true, since = core.now(), heardAt = core.now())
        delay(Duration.ofHours(1).toMillis())
        assertTrue("fetch" in core.done)
        assertEquals(emptyList(), core.used)
    }

    @Test
    fun `a part that starts after us is heard as well`() = test {
        core.ports.alert = null
        val phone = WatchPhone(context, core, watches, core.clock(), health = true, line = StandardTestDispatcher(testScheduler)) { it() }
        phone.start()
        core.ports.alert = alert
        settle()
        alert.startSos(SosKind.Sos, id = "s-1")
        settle()
        assertEquals("s-1", summary?.mySos?.sosId)
    }

    @Test
    fun `signing out takes the family off the watch, its photos and everything stored`() = test {
        core.faces = Album(mapOf("https://example.com/1" to Color.RED))
        core.config.value = withPhoto("https://example.com/1")
        val phone = phone()
        core.envelopes.emit(envelope("e-1", "siren.start", "siren:1"))
        phone.received("w1", WatchLink.OK, message("r-1", """, "touchedAt": "$START""""))
        settle()
        assertEquals(setOf("/summary", "/avatar/m-ayse"), watches.items.keys)
        assertTrue("wear-ok" in core.storage.files)
        core.signOut()
        settle()
        assertEquals(setOf("/summary"), watches.items.keys)
        assertEquals(false, summary?.signedIn)
        assertEquals(emptyList(), summary?.members)
        assertTrue(core.storage.files.isEmpty())
    }

    @Test
    fun `right after signing in the watch waits for the family`() = test {
        core.session.value = null
        core.config.value = null
        phone()
        assertEquals(false, summary?.signedIn)
        core.session.value = DeviceSession("https://api.example.com", "d-1", "token", "de")
        settle()
        assertEquals(false, summary?.signedIn)
        core.config.value = FakeCore.config(FakeCore.FAMILY)
        settle()
        assertEquals(true, summary?.signedIn)
        assertEquals("de", summary?.lang)
    }

    @Test
    fun `an SOS and its end reach the watch in this order`() = test {
        phone()
        core.envelopes.emit(envelope("e-1", "sos.start", "sos:s-9"))
        settle()
        // This is how fb_alert ends one: first its card goes, then everybody hears the news.
        core.notifier.cancel("sos:s-9")
        core.envelopes.emit(envelope("e-2", "sos.end", "sos:s-9"))
        advanceTimeBy(5_000)
        assertEquals(listOf("e-1", "e-2"), watches.sent.map { Envelope.parse(it.substringAfter("/alert "))?.id })
    }

    @Test
    fun `the watch hears our answer before the end of the alert, also when the server is quicker`() = test {
        val slow = object : FbCoreApi by core {
            override suspend fun act(token: String, input: String?, wait: Duration, id: String?): Delivery {
                core.notifier.over.emit("siren:12")
                delay(700)
                return Delivery.Delivered(null)
            }
        }
        val phone = phone(slow)
        core.envelopes.emit(envelope("e-1", "siren.start", "siren:12", """{ "answerToken": "tok" }"""))
        settle()
        phone.received("w1", WatchLink.SIREN_ANSWER, message("r-1", """, "token": "tok", "touchedAt": "$START""""))
        settle()
        assertEquals(listOf("w1 /alert", "w1 /result", "w1 /alert/end"), watches.heard())
    }

    @Test
    fun `a call for help does not stand behind a question about the family`() = test {
        val stuck = object : FbCoreApi by core {
            override suspend fun fetchConfig(): DeviceConfig? = awaitCancellation()
        }
        val phone = phone(stuck)
        phone.received("w1", WatchLink.REFRESH, message("r-1"))
        phone.received("w1", WatchLink.SOS_START, message("r-2", """, "id": "s-1", "kind": "sos""""))
        runCurrent()
        assertEquals("""w1 /result {"requestId":"r-2","ok":true}""", watches.sent.single())
        advanceTimeBy(7_000)
        assertEquals("""w1 /result {"requestId":"r-1","ok":false}""", watches.sent.last())
    }

    @Test
    fun `an alert that does not get through is sent once more after a moment`() = test {
        phone()
        watches.blocked = true
        core.envelopes.emit(envelope("e-1", "siren.start", "siren:12"))
        settle()
        watches.blocked = false
        settle()
        assertEquals(emptyList(), watches.heard())
        advanceTimeBy(5_000)
        assertEquals(listOf("w1 /alert"), watches.heard())
        advanceTimeBy(60_000)
        assertEquals(emptyList(), watches.heard())
    }

    @Test
    fun `what came during a silent SOS rings when that is over`() = test {
        phone()
        alert.startSos(SosKind.Silent, id = "s-1")
        core.envelopes.emit(envelope("e-1", "siren.start", "siren:12"))
        settle()
        assertEquals(emptyList(), watches.heard())
        alert.endSos("s-1", SosEnd.Safe)
        settle()
        assertEquals(listOf("w1 /alert"), watches.heard())
    }

    @Test
    fun `one fault does not end everything that follows`() = test {
        phone()
        core.ports.alert = object : online.fambrella.core.AlertPort by alert {
            override val quiet get() = error("broken")
        }
        core.envelopes.emit(envelope("e-1", "siren.start", "siren:12"))
        settle()
        core.ports.alert = alert
        core.envelopes.emit(envelope("e-2", "siren.start", "siren:13"))
        settle()
        assertTrue(watches.heard().isNotEmpty())
    }

    @Test
    fun `photos come along, are replaced and go again`() = test {
        core.faces = Album(mapOf("https://example.com/1" to Color.RED, "https://example.com/2" to Color.BLUE))
        core.config.value = withPhoto("https://example.com/1")
        phone()
        assertEquals(setOf("/summary", "/avatar/m-ayse"), watches.items.keys)
        assertTrue(watches.items.getValue("/avatar/m-ayse").size < 20 * 1024)
        assertEquals(Color.RED, colour())
        watches.written.clear()
        core.link.value = LinkState(connected = true, since = START, heardAt = core.now())
        settle()
        assertEquals(emptyList(), watches.written)
        core.config.value = withPhoto("https://example.com/2")
        settle()
        assertEquals(Color.BLUE, colour())
        core.config.value = FakeCore.config(FakeCore.FAMILY)
        settle()
        assertEquals(setOf("/summary"), watches.items.keys)
    }

    @Test
    fun `a photo that cannot be loaded is left out and does not hold up anything`() = test {
        val album = Album(emptyMap(), slow = 5_000).also { core.faces = it }
        core.config.value = withPhoto("https://example.com/1")
        phone()
        alert.startSos(SosKind.Sos, id = "s-1")
        settle()
        assertEquals("s-1", summary?.mySos?.sosId)
        // Not at every sign of life of the server, but when the connection is back.
        repeat(10) {
            advanceTimeBy(60_000)
            core.link.value = LinkState(connected = true, since = START, heardAt = core.now())
        }
        assertEquals(1, album.loaded)
        core.link.value = LinkState(connected = false, since = core.now(), heardAt = core.now())
        settle()
        core.link.value = LinkState(connected = true, since = core.now(), heardAt = core.now())
        advanceTimeBy(60_000)
        assertEquals(2, album.loaded)
        assertEquals(setOf("/summary"), watches.items.keys)
    }

    @Test
    fun `the settings page learns how things are with the watch`() = test {
        val phone = phone()
        assertEquals("connected", phone.state())
        watches.mine = listOf(Watch("w1", inReach = false))
        assertEquals("away", phone.state())
        watches.mine = emptyList()
        assertEquals("none", phone.state())
        watches.others = true
        assertEquals("appMissing", phone.state())
    }

    private fun colour(): Int {
        val bytes = watches.items.getValue("/avatar/m-ayse")
        val photo = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        assertEquals("96 x 96", "${photo.width} x ${photo.height}")
        val seen = photo.getPixel(48, 48)
        // The packing changes a colour a little.
        return listOf(Color.RED, Color.BLUE).single { c -> listOf(Color::red, Color::green, Color::blue).all { kotlin.math.abs(it(c) - it(seen)) < 12 } }
    }

    private fun withPhoto(url: String) = FakeCore.config(FakeCore.FAMILY.replaceFirst("\"photoUrl\": null", "\"photoUrl\": \"$url\""))

    /** Photos of one colour. Everybody else is grey, like initials. */
    private class Album(private val photos: Map<String, Int>, private val slow: Long = 0) : Faces {
        var loaded = 0

        override suspend fun cached(face: Face, sizePx: Int): Bitmap =
            Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888).apply { eraseColor(photos[face.photoUrl] ?: Color.GRAY) }

        override suspend fun load(face: Face, sizePx: Int, wait: Duration): Bitmap {
            loaded++
            delay(slow)
            return cached(face, sizePx)
        }
    }
}
