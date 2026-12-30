package online.fambrella.location.crash

import kotlin.math.cos
import kotlin.math.sin
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import online.fambrella.location.Fix
import online.fambrella.location.Geo
import online.fambrella.location.Spot
import org.junit.Test

class DriveLogTest {
    private val log = DriveLog()

    /** A position [second] seconds after the start and [east] metres away from it. */
    private fun fix(second: Double, kmh: Number?, east: Double = 0.0, north: Double = 0.0, mock: Boolean = false) = Fix(
        at = START + (second * 1000).toLong(),
        spot = Geo.beside(Spot(41.0, 29.0), east, north),
        accuracy = 5f,
        speed = kmh?.let { it.toFloat() / 3.6f },
        mock = mock,
    )

    private fun at(second: Double) = START + (second * 1000).toLong()

    @Test
    fun `a speed that nobody measured is unknown and not zero`() {
        log.add(fix(0.0, null))
        log.add(fix(1.0, null))
        assertNull(log.speedAt(at(1.0)))
        assertNull(log.speedBefore(at(1.0)))
    }

    @Test
    fun `came with the highest speed of the last three seconds`() {
        listOf(90, 60, 50, 40, 20).forEachIndexed { i, kmh -> log.add(fix(i.toDouble(), kmh)) }
        assertEquals(60f, log.speedBefore(at(4.0))!!, 0.1f)
    }

    @Test
    fun `in a tunnel the last speed counts for a minute`() {
        log.add(fix(0.0, 80))
        assertEquals(80f, log.speedBefore(at(55.0))!!, 0.1f)
        assertNull(log.speedBefore(at(65.0)))
    }

    @Test
    fun `between two positions the speed changes evenly, unless they are far apart`() {
        log.add(fix(0.0, 60))
        log.add(fix(2.0, 40))
        assertEquals(50f, log.speedAt(at(1.0))!!, 0.1f)
        log.add(fix(11.0, 0))
        assertNull(log.speedAt(at(6.0)))
        log.add(fix(21.0, 0))
        assertEquals(0f, log.speedAt(at(16.0))!!, 0.1f)
    }

    @Test
    fun `a position that comes late is sorted in`() {
        log.add(fix(0.0, 60))
        log.add(fix(2.0, 0))
        log.add(fix(1.0, 50))
        assertEquals(50f, log.speedAt(at(1.0))!!, 0.1f)
        assertEquals(at(2.0), log.heardUntil)
    }

    @Test
    fun `a ride has to lead somewhere`() {
        for (second in 0..29) log.add(fix(second.toDouble(), 60, east = second * 16.7))
        assertFalse(log.isUnderway)
        for (second in 30..32) log.add(fix(second.toDouble(), 60, east = second * 16.7))
        assertTrue(log.isUnderway)
    }

    @Test
    fun `round and round is not a ride`() {
        for (second in 0..600) log.add(fix(second.toDouble(), 80, 200 * sin(second / 9.0), 200 * cos(second / 9.0)))
        assertFalse(log.isUnderway)
    }

    @Test
    fun `walking somewhere is not a ride either`() {
        for (second in 0..900) log.add(fix(second.toDouble(), 6, east = second * 1.7))
        assertFalse(log.isUnderway)
    }

    @Test
    fun `a new ride begins after standing for five minutes`() {
        for (second in 0..60) log.add(fix(second.toDouble(), 60, east = second * 16.7))
        for (second in 61..300) log.add(fix(second.toDouble(), 0, east = 1000.0))
        assertTrue(log.isUnderway)
        for (second in 301..400) log.add(fix(second.toDouble(), 0, east = 1000.0))
        assertFalse(log.isUnderway)
        log.add(fix(401.0, 60, east = 1000.0))
        assertFalse(log.isUnderway)
        log.add(fix(440.0, 60, east = 1650.0))
        assertTrue(log.isUnderway)
    }

    @Test
    fun `positions somebody made up do not count`() {
        for (second in 0..60) log.add(fix(second.toDouble(), 60, east = second * 16.7, mock = true))
        assertFalse(log.isUnderway)
        assertNull(log.speedBefore(at(60.0)))
    }

    @Test
    fun `sees from the places alone that it went on`() {
        log.add(fix(0.0, null))
        log.add(fix(20.0, null, east = 90.0))
        assertFalse(log.travelled(at(0.0), at(20.0)))
        log.add(fix(30.0, null, east = 300.0))
        assertTrue(log.travelled(at(0.0), at(30.0)))
    }

    private companion object {
        const val START = 1_000_000L
    }
}
