package online.fambrella.location.crash

import kotlin.test.assertEquals
import kotlin.test.assertTrue
import org.junit.Test

class SensorClockTest {
    private val clock = SensorClock()

    /** A batch of [seconds], with a reading every 10 ms, that arrives at [now]. Gives back the time of the newest. */
    private fun batch(now: Long, seconds: Double, behind: Long = 0): Long {
        var newest = 0L
        for (back in (seconds * 100).toInt() downTo 0) newest = clock.inOurs(now - behind - back * 10 * MS, now)
        return newest
    }

    @Test
    fun `leaves the times alone when they are right, also if the readings have waited`() {
        assertEquals(500 * SEC, clock.inOurs(500 * SEC, 500 * SEC + 3 * MS))
        assertEquals(501 * SEC, clock.inOurs(501 * SEC, 503 * SEC))
        assertEquals(510 * SEC, clock.inOurs(510 * SEC, 600 * SEC))
    }

    @Test
    fun `brings a clock that counts from another day into ours after the first batch`() {
        val away = 1_700_000_000 * SEC
        for (second in 100..110L step 2) {
            val now = second * SEC
            val newest = batch(now, seconds = 2.0, behind = -away)
            assertTrue(now - newest in -100 * MS..100 * MS, "${(now - newest) / MS} ms")
        }
    }

    @Test
    fun `follows a clock that stands while the phone sleeps`() {
        var asleep = 3600 * SEC
        for (second in 4000..4100L step 2) {
            val now = second * SEC
            val newest = batch(now, seconds = 2.0, behind = asleep)
            assertTrue(now - newest in -100 * MS..5 * SEC, "${(now - newest) / MS} ms")
            asleep += SEC / 2
        }
    }

    private companion object {
        const val MS = 1_000_000L
        const val SEC = 1_000 * MS
    }
}
