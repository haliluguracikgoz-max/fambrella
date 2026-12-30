package online.fambrella.location.crash

import java.util.Locale
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import online.fambrella.location.crash.Sensitivity.High
import online.fambrella.location.crash.Sensitivity.Low
import online.fambrella.location.crash.Sensitivity.Normal
import online.fambrella.location.crash.Situation.Kind
import org.junit.Test

/**
 * Plays many made-up rides to the detector. What that proves and what not is written at the top of `Signals.kt`:
 * whatever is counted here are these rides and not real crashes.
 */
class SituationsTest {
    private fun of(kind: Kind) = results.filterKeys { it.kind == kind }

    private fun share(name: String, level: Sensitivity) =
        results.entries.single { it.key.name == name }.value.share(level)

    @Test
    fun `nothing that happens every day raises the alarm, whatever the level`() {
        assertEquals(emptySet(), of(Kind.Ordinary).filterValues { it.alarms.sum() > 0 }.keys)
    }

    @Test
    fun `finds crashes at the normal and at the high level`() {
        assertEquals(emptySet(), of(Kind.Crash).filterValues { it.share(Normal) < 85 || it.share(High) < 85 }.keys)
    }

    @Test
    fun `finds the severe ones at the low level, too`() {
        for (place in listOf("phone fixed", "in a pocket")) {
            for (hit in listOf("wall at 48-60 km/h", "half a wall at 60-95", "car ahead, loses 25-40")) {
                assertTrue(share("$hit, $place", Low) >= 90, "$hit, $place")
            }
        }
    }

    @Test
    fun `it makes no difference how late readings and positions arrive`() {
        val severe = situations.first { it.kind == Kind.Crash }
        for (seed in 0 until 20) {
            val ride = severe.ride(seed).record()
            for (batchSec in listOf(0.0, 0.5, 2.0, 3.0)) {
                for (lateSec in listOf(0.0, 1.0, 3.0)) {
                    val alarms = ride.play(Normal, batchSec, lateSec).alarms
                    assertEquals(1, alarms, "seed $seed, readings every $batchSec s, positions $lateSec s late")
                }
            }
        }
    }

    @Test
    fun `keeps the phone awake for little more than a minute at most`() {
        // A minute to decide, five seconds for what is late, one until a second is full and two for the batch.
        val longest = results.values.maxOf { it.awakeSec }
        assertTrue(longest <= 68, "$longest s")
    }

    // What it cannot do. These tests do not ask for anything. They fail when the limits move, so that the words the app
    // finds for them can be put right.

    @Test
    fun `cannot do - a loose phone hides most crashes`() {
        assertTrue(share("wall at 48-60 km/h, phone loose", Normal) < 50)
        assertTrue(share("wall at 48-60 km/h, phone loose", High) < 50)
    }

    @Test
    fun `cannot do - a soft hit during an emergency stop looks like a crash`() {
        assertEquals(0.0, share("emergency stop, hits something soft", Low))
        assertTrue(share("emergency stop, hits something soft", Normal) > 0)
        assertTrue(share("emergency stop, hits something soft", High) > 25)
    }

    @Test
    fun `cannot do - a car that is hit while standing, or rolls over slowly, is not noticed`() {
        assertEquals(0.0, share("hit from behind while standing", High))
        assertTrue(share("rolls over without a hard impact", High) < 10)
    }

    @Test
    fun `cannot do - a fall on skis is taken for a crash`() {
        assertTrue(share("falls while skiing", Normal) > 50)
    }

    @Test
    fun `writes down what comes out`() {
        println("| $RIDES rides each | low | normal | high |\n|---|--:|--:|--:|")
        for ((situation, result) in results) {
            val shares = Sensitivity.entries.joinToString(" | ") { "%.1f %%".format(Locale.ROOT, result.share(it)) }
            println("| $situation | $shares |")
        }
    }

    /** What came out for one situation: rides with an alarm at each level, and the longest time awake. */
    private class Result(val alarms: IntArray, val awakeSec: Double) {
        /** In percent of the rides. */
        fun share(level: Sensitivity) = alarms[level.ordinal] * 100.0 / RIDES
    }

    private companion object {
        /** More of them for a table to publish: the system property `crash.rides`. */
        val RIDES = System.getProperty("crash.rides")?.toInt() ?: 40

        val results: Map<Situation, Result> by lazy {
            situations.associateWith { situation ->
                val alarms = IntArray(Sensitivity.entries.size)
                var awakeSec = 0.0
                for (seed in 0 until RIDES) {
                    val ride = situation.ride(seed).record()
                    for (level in Sensitivity.entries) {
                        val heard = ride.play(level)
                        if (heard.alarms > 0) alarms[level.ordinal]++
                        awakeSec = maxOf(awakeSec, heard.awakeSec)
                    }
                }
                Result(alarms, awakeSec)
            }
        }
    }
}
