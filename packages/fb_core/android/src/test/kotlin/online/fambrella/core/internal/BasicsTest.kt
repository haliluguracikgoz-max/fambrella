package online.fambrella.core.internal

import androidx.core.app.NotificationCompat
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import online.fambrella.core.internal.notify.FacesImpl
import online.fambrella.core.internal.notify.ServiceNotice
import online.fambrella.core.internal.notify.ServiceNotice.Look
import online.fambrella.core.internal.notify.ServiceNotice.Mood
import online.fambrella.core.internal.service.aimEarly
import online.fambrella.core.internal.store.Sealer

class ServerClockTest {
    private var wall = 1_000_000L
    private var elapsed = 5_000L
    private var boot = 1
    private var automatic = false
    private val clock = ServerClock({ wall }, { elapsed }, { boot }, { automatic })

    private fun pass(ms: Long) {
        wall += ms
        elapsed += ms
    }

    @Test
    fun `before the first answer the phone's own clock counts`() {
        assertEquals(1_000_000, clock.now())
        assertNull(clock.known)
    }

    @Test
    fun `follows the server, whatever happens to the phone's clock`() {
        assertEquals(500_000, clock.set(Instant.ofEpochMilli(1_500_000)))
        pass(60_000)
        assertEquals(1_560_000, clock.now())
        wall = 0
        assertEquals(1_560_000, clock.now())
    }

    @Test
    fun `small differences come from the network and do not make time jump`() {
        clock.set(Instant.ofEpochMilli(1_500_000))
        pass(10_000)
        assertEquals(0, clock.set(Instant.ofEpochMilli(1_511_000)))
        assertEquals(1_510_000, clock.now())
        assertEquals(3_000, clock.set(Instant.ofEpochMilli(1_513_000)))
    }

    @Test
    fun `after a restart a wrong clock is still corrected`() {
        clock.set(Instant.ofEpochMilli(1_500_000))
        val saved = clock.known
        wall += 100_000
        elapsed = 10
        boot = 2
        val after = ServerClock({ wall }, { elapsed }, { boot }, { automatic }).apply { restore(saved) }
        assertEquals(1_600_000, after.now())
        // Unless the phone sets its clock by itself: then it has been put right meanwhile.
        automatic = true
        assertEquals(1_100_000, after.now())
    }

    @Test
    fun `whoever sets the phone's clock changes nothing, also after a restart`() {
        val start = 1_800_000_000_000
        for (wrong in listOf(60 * MINUTE, -60 * MINUTE, 1440 * MINUTE, -1440 * MINUTE)) {
            wall = start
            elapsed = 5_000
            boot = 1
            val clock = ServerClock({ wall }, { elapsed }, { boot }, { automatic })
            clock.set(Instant.ofEpochMilli(start))
            assertFalse(clock.measure())
            pass(TEN_MINUTES)
            wall += wrong
            assertTrue(clock.measure())
            assertFalse(clock.measure())
            assertEquals(start + TEN_MINUTES, clock.now())
            // The server says the same time as before, so there is nothing to be corrected.
            assertEquals(0, clock.set(Instant.ofEpochMilli(start + TEN_MINUTES)))

            pass(TEN_MINUTES)
            elapsed = 9_000
            boot = 2
            val after = ServerClock({ wall }, { elapsed }, { boot }, { automatic }).apply { restore(clock.known) }
            assertEquals(start + 2 * TEN_MINUTES, after.now())
            // What was known before a restart says nothing about who sets the clock after it.
            wall += wrong
            assertFalse(after.measure())
        }
    }

    @Test
    fun `alarms are set on the clock nobody can change`() {
        clock.set(Instant.ofEpochMilli(1_500_000))
        assertEquals(elapsed + 7_000, clock.toElapsed(Instant.ofEpochMilli(1_507_000)))
    }

    @Test
    fun `a phone ten minutes fast or slow rings when the server does, and the app hears by how much it is off`() {
        for (wrong in listOf(TEN_MINUTES, -TEN_MINUTES)) {
            val start = 1_800_000_000_000
            val end = Instant.ofEpochMilli(start + 24 * MINUTE)
            wall = start + wrong
            elapsed = 5_000
            boot = 1
            val clock = ServerClock({ wall }, { elapsed }, { boot }, { automatic })
            assertEquals(0, clock.ahead())
            clock.set(Instant.ofEpochMilli(start))
            assertEquals(-wrong, clock.ahead())
            assertEquals(elapsed + 24 * MINUTE, clock.toElapsed(end))

            // Without internet, after ten minutes, switched off and on again.
            pass(TEN_MINUTES)
            elapsed = 9_000
            boot = 2
            val after = ServerClock({ wall }, { elapsed }, { boot }, { automatic }).apply { restore(clock.known) }
            assertEquals(-wrong, after.ahead())
            assertEquals(elapsed + 14 * MINUTE, after.toElapsed(end))
        }
    }

    @Test
    fun `the app hears it when somebody puts the phone's clock right or wrong`() {
        clock.set(Instant.ofEpochMilli(1_500_000))
        assertEquals(500_000, clock.ahead())
        wall = 1_500_000
        assertEquals(0, clock.ahead())
        wall = 1_500_000 + TEN_MINUTES
        assertEquals(-TEN_MINUTES, clock.ahead())
    }

    private companion object {
        const val MINUTE = 60_000L
        const val TEN_MINUTES = 10 * MINUTE
    }
}

class AwakeTimeTest {
    private var now = 1_000_000L
    private val time = AwakeTime { now }

    @Test
    fun `locks that overlap count once`() {
        val a = time.begin(10_000)
        now += 1_000
        val b = time.begin(10_000)
        now += 2_000
        time.end(a)
        now += 3_000
        time.end(b)
        now += 600_000
        assertEquals("6 s in 10 min", time.text())
    }

    @Test
    fun `a lock that nobody releases counts only as long as it lasts`() {
        time.begin(10_000)
        now += 3600_000
        assertEquals("10 s in 60 min", time.text())
    }

    @Test
    fun `starts over`() {
        val a = time.begin(10_000)
        now += 5_000
        time.restart()
        now += 1_000
        time.end(a)
        now += 119_000
        assertEquals("1 s in 2 min", time.text())
    }
}

class WakeLocksTest {
    private var now = 1_000_000L
    private val asked = ArrayList<String>()
    private val aside = ArrayList<() -> Unit>()
    private var fails = false
    private val locks = WakeLocks({ now }, object : WakeLocks.Phone {
        override fun hold(ms: Long) {
            asked += "hold $ms"
            if (fails) throw SecurityException()
        }
        override fun letGo() { asked += "let go" }
    }, aside::add)

    private fun later() = aside.toList().also { aside.clear() }.forEach { it() }

    @Test
    fun `sixty envelopes in one moment ask Android once, and once more when the last is done`() {
        val held = List(60) { locks.take().also { now += 5 } }
        assertEquals(listOf("hold 12000"), asked)
        held.drop(1).forEach { it.release() }
        later()
        assertEquals(listOf("hold 12000"), asked)
        held.first().release()
        held.first().release()
        assertEquals(1, aside.size, "nobody waits until Android has let go")
        later()
        assertEquals(listOf("hold 12000", "let go"), asked)
    }

    @Test
    fun `holding on for longer keeps nobody waiting while there is time`() {
        locks.take()
        now += 5_000
        locks.take()
        locks.take()
        assertEquals(listOf("hold 12000"), asked)
        assertEquals(1, aside.size)
        later()
        assertEquals(listOf("hold 12000", "hold 12000"), asked)
    }

    @Test
    fun `when it ends soon, whoever comes waits for Android`() {
        locks.take()
        now += 9_000
        locks.take()
        assertEquals(listOf("hold 12000", "hold 12000"), asked)
        assertEquals(0, aside.size)
    }

    @Test
    fun `somebody comes before Android has let go`() {
        locks.take().release()
        val next = locks.take()
        later()
        assertEquals(listOf("hold 12000"), asked, "it is still held, and still needed")
        next.release()
        later()
        locks.take()
        assertEquals(listOf("hold 12000", "let go", "hold 12000"), asked)
    }

    @Test
    fun `a forgotten lock keeps nobody awake and does not spare the next one the question`() {
        locks.take()
        now += 60_000
        val next = locks.take()
        assertEquals(listOf("hold 12000", "hold 12000"), asked)
        next.release()
        later()
        assertEquals("let go", asked.last())
    }

    @Test
    fun `when Android fails, the next one asks again`() {
        fails = true
        locks.take().release()
        fails = false
        locks.take()
        assertEquals(listOf("hold 12000", "hold 12000"), asked)
    }
}

class LinksTest {
    private fun path(link: String?) = Links.normalize(link, "www.fambrella.online")

    @Test
    fun `every way to write a link leads to the same page`() {
        for (link in listOf("fambrella://chat/1", "fambrella:///chat/1", "https://www.fambrella.online/chat/1", "/chat/1", "HTTPS://WWW.FAMBRELLA.ONLINE/chat/1/")) {
            assertEquals("/chat/1", path(link), link)
        }
        assertEquals("/today?dose=5", path("fambrella://today?dose=5"))
        assertEquals("/home", path("https://www.fambrella.online"))
        assertEquals("/home", path("fambrella://"))
    }

    @Test
    fun `other addresses and nonsense are none of ours`() {
        for (link in listOf(null, "", " ", "https://example.com/sos/1", "http://www.fambrella.online/sos/1", "//example.com/x", "javascript:alert(1)", "tel:112", "https://www.fambrella.online.example.com/", "fambrella://a b", "/" + "x".repeat(3000))) {
            assertNull(path(link), "$link")
        }
    }

    @Test
    fun `the same page in another family is another page`() {
        assertEquals("/today?family=f-1", Links.page("/today?family=f-1"))
        assertEquals("/today?family=f-1", Links.page("/today?dose=5&family=f-1"))
        assertEquals("/today", Links.page("/today?dose=5"))
        // An id belongs to one family only.
        assertEquals("/chat/c-1", Links.page("/chat/c-1?family=f-1"))
        assertEquals(Links.page("/chat/c-1"), Links.page("/chat/c-1?family=f-1"))
    }

    @Test
    fun `nobody climbs out of the path`() {
        assertEquals("/sos/1", path("/../sos/./1"))
    }
}

class SealerTest {
    private val sealer = Sealer(Sealer.newKey())
    private val text = "Ayşe".toByteArray()

    @Test
    fun `opens what it has sealed, and never writes the same twice`() {
        val sealed = sealer.seal(text, "a")
        assertContentEquals(text, sealer.open(sealed, "a"))
        assertFalse(sealed.contentEquals(sealer.seal(text, "a")))
        assertFalse(String(sealed, Charsets.ISO_8859_1).contains(String(text, Charsets.ISO_8859_1)))
    }

    @Test
    fun `damaged, renamed or foreign data gives nothing and does not throw`() {
        val sealed = sealer.seal(text, "a")
        assertNull(sealer.open(sealed, "b"))
        assertNull(Sealer(Sealer.newKey()).open(sealed, "a"))
        assertNull(sealer.open(ByteArray(0), "a"))
        assertNull(sealer.open(sealed.copyOf(20), "a"))
        for (i in sealed.indices) assertNull(sealer.open(sealed.clone().also { it[i] = (it[i] + 1).toByte() }, "a"), "$i")
    }
}

class InitialTest {
    @Test
    fun `the first letter as a whole, like in the app`() {
        assertEquals("İ", FacesImpl.initialOf("ilayda"))
        assertEquals("A", FacesImpl.initialOf(" ayşe  nur yılmaz "))
        assertEquals("?", FacesImpl.initialOf("  "))
        assertEquals("\uD83D\uDC75", FacesImpl.initialOf("\uD83D\uDC75 "))
        assertEquals("E\u0301", FacesImpl.initialOf("e\u0301lif"))
        assertEquals("م", FacesImpl.initialOf("محمد"))
    }

    @Test
    fun `a photo is the same under its next address`() {
        val photo = "https://api.example.com/v1/media/b"
        assertEquals(FacesImpl.nameOf(photo), FacesImpl.nameOf("$photo?until=1&key=x"))
        assertEquals(FacesImpl.nameOf("$photo?until=1&key=x"), FacesImpl.nameOf("$photo?until=2&key=y"))
        assertNotEquals(FacesImpl.nameOf(photo), FacesImpl.nameOf("${photo}c?until=1&key=x"))
    }
}

class AimEarlyTest {
    /** What Android does with an alarm that is not exact: it rings at the end of its window when nothing else wakes the phone. */
    private fun latest(now: Long, from: Long) = from + (from - now) * 3 / 4

    @Test
    fun `has rung in time, however long it was ahead`() {
        for (ahead in listOf(1_000L, 45_000L, 15 * 60_000L, 8 * 3600_000L)) {
            val from = aimEarly(5_000, 5_000 + ahead)
            assertTrue(latest(5_000, from) <= 5_000 + ahead, "$ahead")
        }
    }

    @Test
    fun `comes closer quickly when it always rings as early as it may`() {
        var now = 0L
        val at = 8 * 3600_000L
        var times = 0
        while (at - now > 10_000) {
            now = aimEarly(now, at)
            times++
        }
        assertTrue(times <= 10, "$times")
    }

    @Test
    fun `what is due already stays as it is`() {
        assertEquals(100, aimEarly(100, 100))
        assertEquals(50, aimEarly(100, 50))
    }
}

class StopButtonTest {
    @Test
    fun `only Android's own words for the button in the list of active apps count`() {
        assertTrue(isStopButton("[STOP APP] fully stop online.fambrella.app/0 by user request"))
        assertTrue(isStopButton("fully stop online.fambrella.app/0 by user request"))
        for (other in listOf(null, "", "stop online.fambrella.app due to from pid 1", "[REMOVE TASK] remove task", "[KILL BACKGROUND] kill background", "stop online.fambrella.app due to installPackageLI")) {
            assertFalse(isStopButton(other), other)
        }
    }
}

class NoticeLookTest {
    @Test
    fun `begins with what it showed last, and survives nonsense`() {
        val look = Look(Mood.Connected, listOf("Konumun 3 kişiyle paylaşılıyor", "\"x\""), "/sharing")
        assertEquals(look, Look.read(look.write()))
        assertEquals(Look(Mood.Offline), Look.read(Look(Mood.Offline).write()))
        assertEquals(Look(Mood.Connected, off = true), Look.read(Look(Mood.Connected, off = true).write()))
        assertEquals(Look(Mood.Offline, healthCard = true), Look.read(Look(Mood.Offline, healthCard = true).write()))
        for (broken in listOf(null, "", "{", "[]", "{}", """{"mood":"Sunny"}""")) assertNull(Look.read(broken), broken)
    }

    @Test
    fun `everybody may read the permanent notification on the lock screen`() {
        for (mood in listOf(Mood.Connected, Mood.Connecting, Mood.Offline)) {
            assertEquals(NotificationCompat.VISIBILITY_PUBLIC, ServiceNotice.visibility(Look(mood), keepsAway = false))
            assertEquals(NotificationCompat.VISIBILITY_SECRET, ServiceNotice.visibility(Look(mood), keepsAway = true))
            // Android writes out one thing there, and that has to be the card with the blood group.
            assertEquals(NotificationCompat.VISIBILITY_SECRET, ServiceNotice.visibility(Look(mood, healthCard = true), keepsAway = false))
        }
        assertEquals(NotificationCompat.VISIBILITY_SECRET, ServiceNotice.visibility(Look(Mood.Leaving), keepsAway = false))
    }
}
