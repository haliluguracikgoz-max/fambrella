package online.fambrella.location

import java.util.Random
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The movements here are invented: the beat and the strength are what one would expect of a walk or a ride. They show that
 * the rule does what it should, not how often it is right with real people and on real roads.
 */
class GaitTest {
    /** What pushes the phone up and down at the second given, in m/s². */
    private fun interface Push {
        fun at(second: Double): Double
    }

    private fun Random.between(from: Double, to: Double) = from + nextDouble() * (to - from)

    /** Whether steps are seen in the [seconds] that a phone listens. [hz] readings a second, never quite in time. */
    private fun Push.isWalk(r: Random, seconds: Double = Gait.LISTENS_MS / 1000.0, hz: Int = 100): Boolean {
        val gait = Gait()
        val tilt = r.between(0.0, 1.5)
        return (0 until (seconds * hz).toInt()).any {
            val t = it / hz.toDouble() + r.between(0.0, 0.2 / hz)
            val g = 9.81 + at(t) + r.nextGaussian() * 0.05
            gait.onSample((t * 1e9).toLong(), (g * sin(tilt)).toFloat(), 0f, (g * cos(tilt)).toFloat())
        }
    }

    /** How many of 1000 are taken for a walk, in percent. */
    private fun share(of: (Random) -> Push) = (1L..1000).count { seed -> Random(seed).let { of(it).isWalk(it) } } / 10.0

    /** Steps of [everySec], [strong] at the most, with a [weaker] left foot. No two are the same. */
    private fun walk(r: Random, everySec: Double, strong: Double, uneven: Double, weaker: Double, steps: Int = 100): Push {
        var at = r.between(0.0, everySec)
        val feet = List(steps) { i ->
            val foot = Triple(at, strong * (if (i % 2 == 0) 1.0 else weaker) * (1 + uneven * r.nextGaussian()), everySec)
            at += everySec * (1 + uneven / 3 * r.nextGaussian())
            foot
        }
        return Push { t ->
            feet.sumOf { (since, much, long) ->
                val x = (t - since) / long
                // The heel, and then the body that goes up and down.
                if (x < -0.5 || x > 1.0) 0.0 else much * (exp(-(x / 0.12) * (x / 0.12)) - 0.45 * exp(-((x - 0.5) / 0.2) * ((x - 0.5) / 0.2)))
            }
        }
    }

    /** A road that shakes a car, which swings [hz] times a second and calms down soon. [strong] on average. */
    private fun road(r: Random, hz: Double, damping: Double, strong: Double): Push {
        val step = 0.005
        val out = DoubleArray(4000)
        var x = 0.0
        var v = 0.0
        val w = 2 * PI * hz
        for (i in -2000 until out.size) {
            val a = -2 * damping * w * v - w * w * x + r.nextGaussian() * 40
            v += a * step
            x += v * step
            if (i >= 0) out[i] = -2 * damping * w * v - w * w * x
        }
        val scale = strong / sqrt(out.sumOf { it * it } / out.size)
        return Push { t -> out[(t / step).toInt().coerceIn(out.indices)] * scale }
    }

    private operator fun Push.plus(other: Push) = Push { at(it) + other.at(it) }
    private fun tremble(hz: Double, strong: Double) = Push { strong * sin(2 * PI * hz * it) }

    /** A bag takes the edge off. */
    private fun Push.inBag(): Push {
        var y = 0.0
        return Push { t -> y += (at(t) - y) * 0.12; y }
    }

    private fun brisk(r: Random) = walk(r, r.between(0.45, 0.6), r.between(3.0, 8.0), 0.12, r.between(0.8, 1.0))
    private fun slow(r: Random) = walk(r, r.between(0.6, 0.85), r.between(1.2, 3.0), 0.2, r.between(0.6, 1.0))
    private fun limping(r: Random) = walk(r, r.between(0.6, 0.85), r.between(1.5, 3.0), 0.25, r.between(0.3, 0.6))

    @Test
    fun `whoever walks is recognised, in a pocket and in a bag`() {
        assertTrue(share(::brisk) > 99)
        assertTrue(share { brisk(it).inBag() } > 95)
        assertTrue(share(::slow) > 95)
        assertTrue(share { slow(it).inBag() } > 85)
        assertTrue(share(::limping) > 60, "somebody who limps is seen the second time")
    }

    @Test
    fun `ten steps through the flat are enough`() {
        assertTrue(share { walk(it, it.between(0.5, 0.7), it.between(2.0, 4.0), 0.18, 0.9, steps = 10) } > 90)
        assertTrue(share { walk(it, it.between(0.5, 0.7), it.between(2.0, 4.0), 0.18, 0.9, steps = 3) } < 10)
    }

    @Test
    fun `a phone in a car, a bus or a train is not carried by anybody`() {
        val engine = { r: Random -> tremble(r.between(10.0, 60.0), r.between(0.2, 1.0)) }
        assertEquals(0.0, share { road(it, it.between(1.0, 1.8), it.between(0.2, 0.4), it.between(0.2, 1.0)) + engine(it) })
        assertEquals(0.0, share { road(it, it.between(1.0, 2.2), it.between(0.12, 0.3), it.between(0.5, 1.8)) + engine(it) })
        assertTrue(share { road(it, it.between(1.1, 2.2), 0.08, it.between(0.5, 1.8)) + engine(it) } < 1, "with worn springs")
        assertEquals(0.0, share { tremble(it.between(1.1, 2.7), it.between(0.1, 0.5)) }, "a washing machine")
    }

    @Test
    fun `a phone that is pushed about, picked up or put down is not carried`() {
        // A robot that cleans the floor bumps into it now and then.
        assertEquals(0.0, share { r ->
            val bumps = List(8) { Triple(r.between(0.0, 9.0), r.between(-6.0, 6.0), r.between(0.03, 0.3)) }
            Push { t -> bumps.sumOf { (at, much, long) -> if (abs(t - at) < long) much * cos((t - at) / long * PI / 2) else 0.0 } }
        })
        assertEquals(0.0, share { Push { 0.0 } })
        // Somebody turns it in the hand. The pull of the earth stays the same, whichever side is up.
        assertEquals(0.0, share { road(it, it.between(0.3, 1.0), 0.7, it.between(0.2, 1.5)) })
    }

    @Test
    fun `a sensor that is slow or fast does as well, and one that stops begins anew`() {
        for (hz in listOf(50, 100, 200, 400)) assertTrue(brisk(Random(1)).isWalk(Random(2), hz = hz), "$hz a second")
        val gait = Gait()
        val steps = brisk(Random(3))
        // Two seconds of steps, then the phone slept, and so on: never enough in one piece.
        val seen = (0 until 5000).any { i ->
            val t = i * 0.01
            gait.onSample(((t + i / 200 * 3) * 1e9).toLong(), 0f, 0f, (9.81 + steps.at(t)).toFloat())
        }
        assertEquals(false, seen)
    }
}
