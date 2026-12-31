package online.fambrella.location

import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import online.fambrella.core.LocPoint

/** What an SOS, an answer and a crossed circle get when they ask where the phone is. */
class WhereaboutsTest {
    private val where = Whereabouts()
    private val home = Fix(0, Day.HOME, 8f)
    private val hours = 3 * 3_600_000L

    private fun beside(metres: Double, accuracy: Float = 10f) = Fix(hours, Geo.beside(Day.HOME, metres, 0.0), accuracy)

    private fun point(second: Long) =
        LocPoint(Instant.ofEpochSecond(second), Day.HOME.lat, Day.HOME.lng, accuracy = 8f, source = "still")

    @Test
    fun `a phone that lies in its place is there now, also when nothing can be measured`() {
        where.onMoved(Rest(home, 0, isSure = true))
        assertEquals(home.copy(at = hours), where.after(found = null, hours))
        assertEquals(home.copy(at = hours), where.after(beside(20.0, accuracy = 40f), hours), "the place is known better")
    }

    @Test
    fun `once nobody looks any more, the old place is never called the present one`() {
        where.onMoved(Rest(home, 0, isSure = true))
        where.onStopped()
        assertNull(where.after(found = null, hours), "whoever asks then takes the last position with its own time")
        val near = beside(20.0, accuracy = 40f)
        assertEquals(near, where.after(near, hours))
        val away = beside(5_000.0)
        assertEquals(away, where.after(away, hours))
    }

    @Test
    fun `nor after a restart, until somebody has looked again`() {
        where.restore(point(5), Rest(home, 0, isSure = true))
        assertNull(where.after(found = null, hours))
        where.onMoved(Rest(home, 0, isSure = true))
        assertEquals(home.copy(at = hours), where.after(found = null, hours))
    }

    @Test
    fun `a phone that is seen elsewhere, or is on its way, is where it is seen`() {
        val away = beside(400.0)
        where.onMoved(Rest(home, 0, isSure = true))
        assertEquals(away, where.after(away, hours))
        where.onMoved(null)
        assertEquals(away, where.after(away, hours))
        assertNull(where.after(found = null, hours))
    }

    @Test
    fun `the last position keeps its own time, and an older one does not replace it`() {
        where.know(point(10))
        where.know(point(5))
        where.onStopped()
        assertEquals(point(10), where.newest.value)
        where.clear()
        assertNull(where.newest.value)
        assertNull(where.rest.value)
    }
}
