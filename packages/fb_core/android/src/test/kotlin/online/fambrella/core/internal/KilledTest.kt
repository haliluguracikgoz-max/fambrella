package online.fambrella.core.internal

import androidx.core.app.NotificationCompat
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import online.fambrella.core.internal.notify.LockScreen
import online.fambrella.core.internal.notify.ServiceNotice
import online.fambrella.core.internal.notify.ServiceNotice.Look
import online.fambrella.core.internal.notify.ServiceNotice.Mood

/** Somebody ends the app in the middle of an SOS. What the next process does and shows first comes from the disk alone. */
class KilledTest {
    /** What outlives the process. */
    private class Disk : LockScreen.Memory, ServiceNotice.Memory, Rest {
        override var keepsAway = false
        override var look: String? = null
        override var paused = false
        override var ended = false
        override var closed = false
        override var interrupted = false
        override var secretly = false

        /** The same as the core does when an SOS begins. */
        fun sos(silent: Boolean) {
            LockScreen(this).onSos(silent, wasThere = !standsStill)
            onSos(silent)
        }

        /** Who can read the first notification of a new process. [silentSos] is what the alert plugin says by then. */
        fun firstNotice(silentSos: Boolean): Int {
            val lockScreen = LockScreen(this)
            lockScreen.onService(silentSos, known = interrupted)
            return ServiceNotice.visibility(ServiceNotice.first(this), lockScreen.keepsAway)
        }
    }

    private val looks = listOf(null) + Mood.entries.filter { it != Mood.Leaving }.flatMap { mood ->
        listOf(Look(mood), Look(mood, listOf("Konumun 3 kişiyle paylaşılıyor"), "/sharing"), Look(mood, off = true)).map { it.write() }
    }

    @Test
    fun `a silent SOS on a paused phone never shows on the lock screen after a kill`() {
        for (look in looks) {
            // The alert plugin may not have said anything yet when the service starts.
            for (told in listOf(true, false)) {
                val disk = Disk().apply { paused = true }
                disk.look = look
                disk.sos(silent = true)
                assertFalse(disk.standsStill)
                repeat(3) { assertEquals(NotificationCompat.VISIBILITY_SECRET, disk.firstNotice(told), "$look, told: $told") }
            }
        }
    }

    @Test
    fun `killed before anything was kept, it does not show either`() {
        for (look in looks) {
            val disk = Disk().apply { paused = true }
            disk.look = look
            // Without the SOS nothing starts the service, and the plugin that does has kept it itself.
            assertTrue(disk.standsStill)
            assertEquals(NotificationCompat.VISIBILITY_SECRET, disk.firstNotice(silentSos = true), "$look")
        }
    }

    @Test
    fun `what everybody could read before a silent SOS does not disappear after a kill`() {
        val disk = Disk()
        disk.sos(silent = true)
        for (told in listOf(true, false)) assertEquals(NotificationCompat.VISIBILITY_PUBLIC, disk.firstNotice(told))
    }

    @Test
    fun `ending the app in the list of active apps does not end an SOS`() {
        for (isPaused in listOf(true, false)) {
            val disk = Disk().apply { paused = isPaused }
            disk.sos(silent = true)
            disk.onEndedInList(signedIn = true)
            assertFalse(disk.ended)
            assertFalse(disk.standsStill)
            // It is over: a phone that was paused rests again, any other one goes on protecting.
            disk.onSos(null)
            assertEquals(isPaused, disk.standsStill)
        }
    }

    /** What stands still because the person, Android's list or the server says so. */
    private val stops = listOf<Disk.(Boolean) -> Unit>({ paused = it }, { ended = it }, { closed = it })

    @Test
    fun `whatever stood still before a silent SOS looks so all the time, also when the app is ended in the list again`() {
        for (stop in stops) {
            val disk = Disk().apply { stop(true) }
            disk.sos(silent = true)
            assertFalse(disk.standsStill)
            assertTrue(disk.looksStill)
            disk.onEndedInList(signedIn = true)
            assertTrue(disk.looksStill)
            disk.onSos(null)
            assertTrue(disk.looksStill)
            assertTrue(disk.standsStill)
        }
    }

    @Test
    fun `what is stopped or started during a silent SOS looks so at once, and the SOS goes on`() {
        for (stop in stops) {
            val disk = Disk()
            disk.sos(silent = true)
            for (on in listOf(true, false, true)) {
                disk.stop(on)
                assertEquals(on, disk.looksStill)
                assertFalse(disk.standsStill)
            }
        }
    }

    @Test
    fun `a loud SOS, or one that becomes loud, shows that everything runs`() {
        val disk = Disk().apply { paused = true }
        disk.sos(silent = false)
        assertFalse(disk.looksStill)
        disk.onSos(null)
        disk.sos(silent = true)
        disk.onSos(silent = false)
        assertFalse(disk.looksStill)
        disk.onSos(null)
        assertTrue(disk.looksStill)
        assertFalse(disk.secretly, "nothing is left of the last one")
    }

    @Test
    fun `at no moment in between it looks as if the protection ran because of a silent SOS`() {
        val seen = mutableListOf<Boolean>()
        val disk = object : Rest {
            override var paused = true
            override var ended = false
            override var closed = false
            override var interrupted = false
                set(value) {
                    field = value
                    seen += looksStill
                }
            override var secretly = false
                set(value) {
                    field = value
                    seen += looksStill
                }
        }
        disk.onSos(silent = true)
        disk.onSos(null)
        assertEquals(setOf(true), seen.toSet())
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    @Test
    fun `an alarm is always ahead during an SOS and never due`() = runTest {
        var due = 0L
        val sos = launch { leaveAlarm { due = currentTime + it } }
        runCurrent()
        repeat(100) {
            assertTrue(due - currentTime in 1..COME_BACK_MS, "in ${due - currentTime} ms")
            advanceTimeBy(7_000)
        }
        // From here on nobody moves it any more: it rings soon.
        sos.cancel()
        assertTrue(due - currentTime in 1..COME_BACK_MS)
    }

    @Test
    fun `without an SOS it ends everything`() {
        val disk = Disk()
        disk.onEndedInList(signedIn = true)
        assertTrue(disk.standsStill)
        disk.sos(silent = false)
        assertFalse(disk.standsStill)
        val nobody = Disk()
        nobody.onEndedInList(signedIn = false)
        assertFalse(nobody.standsStill)
    }
}
