package online.fambrella.location.crash

import java.util.Random
import kotlin.math.abs
import kotlin.math.sqrt
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import org.junit.Test

/** The made-up signals have to agree with what was published, or the other tests say nothing. */
class SignalsTest {
    private fun Recording.g(i: Int) = sqrt(x[i] * x[i] + y[i] * y[i] + z[i] * z[i]) / ImpactMeter.G

    @Test
    fun `a wall is as hard as in the crash tests`() {
        // Full width at 48 km/h: 22.6 g at most, 122 ms (PMC3503406). A car also jumps back by a tenth of its speed.
        val peaks = (1..2).map { shape -> bell(kmh = 53.0, ms = 122.0, shape = shape).max() }
        assertTrue(22.6 in peaks.min()..peaks.max(), "$peaks")
        // In the side: 26 to 30 g for 24 to 40 km/h (NHTSA, struck car).
        assertTrue(sideHit(kmh = 34.0, ms = 70.0).max() in 26.0..30.0)
    }

    @Test
    fun `a push takes as much speed as it should, for a phone that is fixed or carried along`() {
        val car = bell(kmh = 50.0, ms = 120.0, shape = 2)
        for (place in listOf(Place.Holder, Place.Pocket)) {
            val jolt = feel(Random(3), place, car, Vec(1.0, 0.0, 0.0))
            assertEquals(50.0, jolt.push.sumOf { it.x } * 0.0002 * 9.80665 * 3.6, 2.0)
        }
    }

    @Test
    fun `a phone falls as long as physics says, and stops at once on a hard floor`() {
        for ((metres, ms) in listOf(0.3 to 247.0, 0.8 to 404.0)) {
            val jolt = fall(Random(5), metres, Ground.Floor, spin = 0.0)
            val landing = jolt.push.indexOfFirst { abs(it.x) + abs(it.y) + abs(it.z) > 0.01 } * 0.2
            assertEquals(ms, landing, 2.0)
        }
        for (seed in 0..50) {
            val ride = Ride(seed, Phone(rangeG = 16.0)).go(5.0)
            ride.jolt(fall(ride.random, 0.8, Ground.Floor, spin = 0.0)).go(0.44)
            val recording = ride.record()
            val hard = recording.at.indices.count { recording.g(it) > 3 }
            assertTrue(hard <= 3, "$hard readings above 3 g with seed $seed")
        }
    }

    @Test
    fun `a sensor shows no more than it can and as many readings as it should`() {
        val ride = Ride(1, Phone(rangeG = 4.0, hz = 50.0)).go(10.0)
        val recording = ride.jolt(Jolt.firm(ride.up, wave(30.0, 0.1))).go(10.0).record()
        assertEquals(1000.0, recording.at.size.toDouble(), 20.0)
        assertTrue(recording.x.all { abs(it) <= 4.001 * ImpactMeter.G })
        assertTrue(recording.at.toList().zipWithNext().all { (a, b) -> b > a })
    }

    @Test
    fun `the satellites notice late that the car has stopped`() {
        val ride = Ride(1, Phone(lagSec = 2.0))
        ride.jump(60.0)
        ride.go(10.0).jump(0.0).go(10.0)
        val stop = Ride.START * 1000 + 10_000
        val stands = ride.record().fixes.first { it.speed!! < 2 }
        assertTrue(stands.at - stop in 2000.0..3000.0)
    }

    @Test
    fun `the same seed makes the same ride`() {
        val (a, b) = List(2) { situations.last().ride(7).record() }
        assertContentEquals(a.x, b.x)
        assertEquals(a.fixes, b.fixes)
    }
}
