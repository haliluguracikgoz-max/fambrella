package online.fambrella.core

import java.io.IOException
import java.lang.reflect.Proxy
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNotSame
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import org.junit.Test

class DiscretionTest {
    private val start = Instant.parse("2026-12-30T09:12:00Z")
    private var now = start
    private val files = mutableMapOf<String, ByteArray>()
    private var broken = false
    private var core = Core()

    private inner class Alert : AlertPort by nothing() {
        override val quiet = MutableStateFlow(false)
        override val sos = MutableStateFlow<OwnSos?>(null)

        fun runs(kind: SosKind) {
            quiet.value = kind == SosKind.Silent
            sos.value = OwnSos("s-1", kind, now, SosStage.Sent, emptyList())
        }

        fun isOver() {
            quiet.value = false
            sos.value = null
        }
    }

    private inner class Core : FbCoreApi by nothing() {
        val alert = Alert()
        val clearing = mutableListOf<suspend () -> Unit>()
        override val session = MutableStateFlow<DeviceSession?>(DeviceSession("https://api.example.com", "d-1", "token", "tr"))
        override val leaving = MutableStateFlow(false)
        override val looksPaused = MutableStateFlow(false)
        override val config = MutableStateFlow<DeviceConfig?>(null)
        override val link = MutableStateFlow(LinkState(connected = false, since = start, heardAt = start))
        override val ports = Ports().also { it.alert = alert }
        override val storage = object : DeviceStorage by nothing() {
            override suspend fun read(name: String) = if (broken) throw IOException("no") else files[name]

            override suspend fun write(name: String, bytes: ByteArray) = if (broken) throw IOException("no") else files.set(name, bytes)

            override suspend fun delete(name: String) {
                files -= name
            }
        }

        override fun now() = now

        override fun onClear(block: suspend () -> Unit) {
            clearing += block
        }
    }

    private suspend fun look() = Discretion.of(core).look()

    /** What stands there about Can. */
    private suspend fun can(): String = look().summary!!.raw.objects("members").single { it.text("memberId") == "can" }.run {
        val age = time("lastSeenAt")?.let { Duration.between(it, now).toMinutes() }
        listOfNotNull(text("state"), text("placeName"), time("since")?.let { "for ${Duration.between(it, now).toMinutes()}" }, age?.let { "seen $it" }, obj("battery")?.int("pct")?.let { "$it %" }).joinToString()
    }

    private fun pass(minutes: Long) {
        now = now.plus(Duration.ofMinutes(minutes))
    }

    /** Android ends the process and starts it again. */
    private fun restart() {
        val last = core
        core = Core()
        core.config.value = last.config.value
        core.link.value = last.link.value
        core.looksPaused.value = last.looksPaused.value
        core.alert.quiet.value = last.alert.quiet.value
        core.alert.sos.value = last.alert.sos.value
    }

    private fun member(state: String, place: String? = null, since: Long? = null, seen: Long? = null, battery: Int? = null) = """{ "memberId": "can", "name": "Can", "state": "$state",
        "placeName": ${place.json()}, "since": ${since?.let { now.minus(Duration.ofMinutes(it)).toIso() }.json()}, "lastSeenAt": ${seen?.let { now.minus(Duration.ofMinutes(it)).toIso() }.json()},
        "battery": ${battery?.let { """{ "pct": $it, "charging": false }""" }} }"""

    private fun String?.json() = if (this == null) "null" else "\"$this\""

    private fun family(can: String, sos: String? = null, asked: Instant? = null) {
        val question = asked?.let { """{ "checkinId": "c-1", "fromMemberId": "ayse", "fromName": "Ayşe", "askedAt": "${it.toIso()}", "okToken": "a", "helpToken": "b" }""" }
        core.config.value = DeviceConfig.parse(parseJsonObject("""{ "version": 1, "summary": { "familyId": "f-1", "members": [$can],
            "sos": [${sos?.let { """{ "sosId": "s-2", "memberId": "can", "name": "Can", "kind": "$it", "startedAt": "${now.toIso()}" }""" }.orEmpty()}], "question": $question } }""")!!)
    }

    // ---------------------------------------------------------------- one's own

    @Test
    fun `an ordinary day is shown as it is, and nothing is kept of it`() = runTest {
        family(member("ok", "Ev", 45, 2, 80))
        assertSame(core.config.value!!.summary, look().summary)
        core.looksPaused.value = true
        assertTrue(look().paused)
        assertEquals(emptySet(), files.keys)
    }

    @Test
    fun `who stops the protection during an own silent SOS sees that at once, and what is known grows no younger from then on`() = runTest {
        family(member("ok", "Ev", 45, 5))
        core.alert.runs(SosKind.Silent)
        assertEquals("ok, Ev, for 45, seen 5", can())
        core.looksPaused.value = true
        assertTrue(look().paused)
        pass(10)
        core.link.value = LinkState(connected = true, since = now, heardAt = now)
        family(member("low_battery", "Park", 1, 0, 9))
        assertEquals("ok, Ev, for 55, seen 15", can())
        assertEquals(start, look().heardAt)
        restart()
        assertEquals("ok, Ev, for 55, seen 15", can())
        // Nothing changes in the minute in which it ends.
        core.alert.isOver()
        assertTrue(look().paused)
        assertEquals("ok, Ev, for 55, seen 15", can())
    }

    @Test
    fun `who starts it again meanwhile sees the family as it is`() = runTest {
        core.looksPaused.value = true
        family(member("ok", "Ev", 45, 5))
        look()
        core.alert.runs(SosKind.Silent)
        family(member("ok", "Park", 1, 0))
        assertEquals("ok, Ev, for 45, seen 5", can())
        core.looksPaused.value = false
        assertEquals(false, look().paused)
        assertEquals("ok, Park, for 1, seen 0", can())
        core.looksPaused.value = true
        assertEquals("ok, Park, for 1, seen 0", can())
    }

    @Test
    fun `it holds from the first moment, when only the silence is known and the SOS not yet`() = runTest {
        core.looksPaused.value = true
        look()
        core.alert.quiet.value = true
        assertEquals(now, look().since)
    }

    @Test
    fun `what a stopped phone knows stays as old as it was, also after a restart, but an alarm shows at once`() = runTest {
        core.looksPaused.value = true
        family(member("ok", "Ev", 45, 5))
        assertEquals(start, look().heardAt)
        pass(60)
        core.alert.runs(SosKind.Silent)
        core.link.value = LinkState(connected = true, since = now, heardAt = now)
        family(member("low_battery", "Park", 1, 0, 9))
        assertEquals("ok, Ev, for 105, seen 65", can())
        assertEquals(start, look().heardAt)
        assertEquals(now, look().since)
        pass(2)
        restart()
        assertEquals("ok, Ev, for 107, seen 67", can())
        assertEquals(start, look().heardAt)
        family(member("sos", "Park", 3, 0), sos = "silent")
        assertEquals("ok, Ev, for 107, seen 67", can())
        family(member("sos", "Park", 3, 0), sos = "sos")
        assertEquals("sos, Park, for 3, seen 0", can())
        assertTrue(look().paused)
        core.alert.isOver()
        look()
        pass(3)
        assertEquals("sos, Park, for 6, seen 3", can())
        assertEquals(core.link.value.heardAt, look().heardAt)
        assertNull(look().since)
    }

    @Test
    fun `an own SOS that is loud, or becomes loud, hides nothing`() = runTest {
        core.looksPaused.value = true
        look()
        core.alert.runs(SosKind.Silent)
        look()
        core.alert.runs(SosKind.Sos)
        core.looksPaused.value = false
        assertNull(look().since)
        family(member("ok"), asked = now)
        assertEquals("c-1", look().summary?.question?.checkinId)
    }

    @Test
    fun `a question that comes meanwhile waits, and one from before stays`() = runTest {
        family(member("ok"), asked = now.minusSeconds(60))
        look()
        core.alert.runs(SosKind.Silent)
        assertEquals("c-1", look().summary?.question?.checkinId)
        pass(1)
        family(member("ok"), asked = now)
        assertNull(look().summary?.question)
        core.alert.isOver()
        assertNull(look().summary?.question)
        pass(3)
        assertEquals("c-1", look().summary?.question?.checkinId)
    }

    @Test
    fun `an alarm of somebody else shows at once during an own silent one`() = runTest {
        family(member("ok", "Ev", 45, 2))
        look()
        core.alert.runs(SosKind.Silent)
        look()
        family(member("sos", "Park", 1, 0), sos = "sos")
        assertEquals("sos, Park, for 1, seen 0", can())
        assertEquals("sos", look().summary?.raw?.objects("sos")?.single()?.text("kind"))
    }

    @Test
    fun `the red button does not change in the minute in which an SOS ends`() = runTest {
        core.config.value = DeviceConfig.parse(parseJsonObject("""{ "version": 1, "off": true, "alarms": false, "summary": null }""")!!)
        assertEquals(false, look().canCall)
        core.alert.runs(SosKind.Silent)
        assertTrue(look().canCall)
        core.alert.isOver()
        assertTrue(look().canCall)
        pass(3)
        assertEquals(false, look().canCall)
    }

    // ---------------------------------------------------------------- somebody else's

    @Test
    fun `whoever was not to be seen before is not seen now, and their time goes on`() = runTest {
        for (state in listOf("paused", "hidden", "unreachable", "off")) {
            core = Core()
            files.clear()
            family(member(state, seen = 60))
            assertEquals("$state, seen 60", can())
            family(member("sos", "Park", 1, 0, 40), sos = "silent")
            assertEquals("$state, seen 60", can())
            pass(30)
            restart()
            family(member("sos", "Okul", 1, 0, 39), sos = "silent")
            assertEquals("$state, seen 90", can())
            family(member(state, seen = 0))
            assertEquals("$state, seen 90", can())
            pass(2)
            assertEquals("$state, seen 92", can())
            pass(1)
            assertEquals("$state, seen 3", can())
        }
    }

    @Test
    fun `whoever is heard on ordinary days is still heard, but not from that second on, and not where they go`() = runTest {
        family(member("ok", "Ev", 45, 2, 80))
        look()
        family(member("sos", "Ev", 45, 0, 80), sos = "silent")
        assertEquals("ok, Ev, for 45, seen 2, 80 %", can())
        pass(4)
        family(member("sos", "Ev", 49, 0, 79), sos = "silent")
        assertEquals("ok, Ev, for 49, seen 0, 79 %", can())
        family(member("sos", "Park", 0, 0, 14), sos = "silent")
        assertEquals("low_battery, seen 0, 14 %", can())
    }

    @Test
    fun `a battery that was not shared is not shown, and a limit of their own is respected`() = runTest {
        family(member("ok", seen = 1))
        look()
        family(member("sos", seen = 0, battery = 5), sos = "silent")
        look()
        pass(4)
        assertEquals("ok, seen 4", can())
        core = Core()
        files.clear()
        family(member("low_battery", seen = 1, battery = 25))
        look()
        family(member("sos", seen = 0, battery = 24), sos = "silent")
        look()
        pass(4)
        assertEquals("low_battery, seen 4, 24 %", can())
    }

    @Test
    fun `one that becomes loud shows at once`() = runTest {
        family(member("paused", seen = 60))
        look()
        family(member("sos", "Park", 1, 0), sos = "silent")
        look()
        family(member("sos", "Park", 1, 0), sos = "sos")
        assertEquals("sos, Park, for 1, seen 0", can())
    }

    // ---------------------------------------------------------------- the memory

    @Test
    fun `without a memory there is what the server says, only without the word SOS`() = runTest {
        for (lost in listOf<() -> Unit>({ files.clear() }, { files["glance"] = "{ not json".encodeToByteArray() }, { broken = true })) {
            core = Core()
            files.clear()
            broken = false
            core.looksPaused.value = true
            family(member("paused", seen = 60))
            look()
            core.alert.runs(SosKind.Silent)
            family(member("sos", "Park", 1, 0, 40), sos = "silent")
            look()
            lost()
            restart()
            core.looksPaused.value = false
            assertEquals("ok, Park, seen 0, 40 %", can())
            pass(1)
            family(member("sos", "Okul", 0, 0, 12), sos = "silent")
            assertEquals("low_battery, Okul, seen 0, 12 %", can())
            core.alert.isOver()
        }
    }

    @Test
    fun `an old picture does not stand there for longer than an SOS can last`() = runTest {
        core.looksPaused.value = true
        family(member("paused", seen = 60))
        look()
        core.alert.runs(SosKind.Silent)
        family(member("sos", "Park", 1, 0), sos = "silent")
        look()
        pass(12 * 60)
        assertTrue(look().paused)
        assertEquals("paused, seen 780", can())
        pass(3)
        assertEquals("ok, Park, seen 723", can())
        restart()
        assertEquals("ok, Park, seen 723", can())
    }

    @Test
    fun `a clock that was wrong keeps no old picture either`() = runTest {
        pass(24 * 60)
        core.looksPaused.value = true
        look()
        core.alert.runs(SosKind.Silent)
        look()
        core.alert.isOver()
        look()
        now = start
        assertNull(look().since)
    }

    @Test
    fun `signing out takes it along, also when that happens during an own SOS`() = runTest {
        family(member("paused", seen = 60))
        look()
        family(member("sos", "Park", 1, 0), sos = "silent")
        look()
        assertTrue("Can" in files.getValue("glance").decodeToString())
        core.alert.runs(SosKind.Silent)
        core.leaving.value = true
        core.config.value = null
        look()
        assertEquals(emptySet(), files.keys)
        pass(1)
        look()
        assertEquals(emptySet(), files.keys)

        core = Core()
        core.looksPaused.value = true
        look()
        core.clearing.single()()
        assertEquals(emptySet(), files.keys)
    }

    @Test
    fun `nothing in the file says what it is for`() = runTest {
        core.looksPaused.value = true
        family(member("paused", seen = 60))
        look()
        core.alert.runs(SosKind.Silent)
        family(member("sos", "Park", 1, 0), sos = "silent")
        look()
        val text = files.entries.single().run { key + value.decodeToString() }.lowercase()
        for (word in listOf("silent", "sos", "secret", "quiet", "discretion", "hid", "own", "until")) assertTrue(word !in text, "$word in $text")
    }

    @Test
    fun `widgets and watch share one memory`() {
        assertSame(Discretion.of(core), Discretion.of(core))
        assertNotSame(Discretion.of(core), Discretion.of(Core()))
    }

    private companion object {
        /** For what these tests never touch. */
        inline fun <reified T : Any> nothing(): T =
            Proxy.newProxyInstance(T::class.java.classLoader, arrayOf(T::class.java)) { _, method, _ -> error("not here: ${method.name}") } as T
    }
}
