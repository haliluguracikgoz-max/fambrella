package online.fambrella.location.crash

import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue
import online.fambrella.location.Fix
import online.fambrella.location.Geo
import online.fambrella.location.Spot
import online.fambrella.location.crash.CrashDetector.Do
import online.fambrella.location.crash.CrashDetector.Why
import org.junit.Test

private const val G = ImpactMeter.G

/** One rule after the other, with a car on a straight road and signals without any noise. */
class CrashDetectorTest {
    /** The phone lies flat in its holder. */
    private class Car(level: Sensitivity = Sensitivity.Normal) {
        private val detector = CrashDetector(level, range = 8 * G)
        private var metres = 0.0
        var now = 1_000_000L
            private set

        /** What the detector wanted, and when. */
        val heard = ArrayList<Pair<Long, Do>>()
        val wanted get() = heard.map { it.second }
        val crashed get() = Do.Crash in wanted

        /** Drives on for some seconds. [tremble] is what the road or the people do to the phone. */
        fun drive(seconds: Int, kmh: Int, satellites: Boolean = true, tremble: Float = 0.5f) = apply {
            repeat(seconds * 100) {
                metres += kmh / 3.6 / 100
                read(0f, G + if (it % 2 == 0) tremble else -tremble)
                if (satellites && now % 1000 == 0L) fix(kmh)
            }
        }

        fun hit(g: Float, millis: Int) = apply { repeat(millis / 10) { read(g * G, G) } }

        fun falls(millis: Int) = apply { repeat(millis / 10) { read(0f, 0f) } }

        fun shake(seconds: Int) = apply { repeat(seconds * 100) { read(if (it / 10 % 2 == 0) 7 * G else -7 * G, G) } }

        private fun read(x: Float, z: Float) {
            now += 10
            hear(detector.onSample(now * 1_000_000, x, 0f, z))
        }

        private fun fix(kmh: Int) {
            val spot = Geo.beside(Spot(41.0, 29.0), metres, 0.0)
            hear(detector.onFix(Fix(now, spot, accuracy = 5f, speed = kmh / 3.6f)))
        }

        private fun hear(what: List<Do>) = what.forEach { heard += now to it }
    }

    @Test
    fun `a crash is a hard impact at speed, then no speed, then standing still`() {
        val car = Car().drive(60, kmh = 60)
        assertTrue(car.heard.isEmpty())
        val at = car.now
        car.hit(12f, 100)
        val awake = assertIs<Do.StayAwake>(car.wanted.single())
        assertTrue(awake.until - at in 66_000..66_100)

        car.drive(18, kmh = 0)
        assertFalse(car.crashed)
        car.drive(12, kmh = 0)
        assertEquals(Do.Crash, car.wanted.last())
        assertTrue(car.heard.last().first - at in 20_000..25_000)
    }

    @Test
    fun `the more sensitive, the sooner it is sure`() {
        val seconds = Sensitivity.entries.map { level ->
            val car = Car(level).drive(60, kmh = 60)
            val at = car.now
            car.hit(12f, 100).drive(60, kmh = 0)
            (car.heard.single { it.second == Do.Crash }.first - at) / 1000
        }
        // As long as it has to stand still, and two seconds until the first and the last of them are complete.
        assertEquals(listOf(32L, 22L, 12L), seconds)
    }

    @Test
    fun `is off until the ride has led half a kilometre away`() {
        assertTrue(Car().drive(25, kmh = 60).hit(12f, 100).drive(60, kmh = 0).heard.isEmpty())
        assertTrue(Car().drive(35, kmh = 60).hit(12f, 100).drive(60, kmh = 0).crashed)
    }

    @Test
    fun `whoever drives on has not crashed`() {
        val car = Car().drive(60, kmh = 60).hit(12f, 100).drive(30, kmh = 50)
        assertEquals(Do.Dismiss(Why.DrivesOn), car.wanted.last())
        assertEquals(2, car.heard.size)
    }

    @Test
    fun `a car may roll on for some seconds, and stand for a moment before it drives on`() {
        assertTrue(Car().drive(60, kmh = 60).hit(12f, 100).drive(7, kmh = 30).drive(40, kmh = 0).crashed)
        val stopped = Car().drive(60, kmh = 60).hit(12f, 100).drive(15, kmh = 0).drive(30, kmh = 40)
        assertEquals(Do.Dismiss(Why.DrivesOn), stopped.wanted.last())
    }

    @Test
    fun `what happens in a parked car is no crash`() {
        val car = Car().drive(60, kmh = 60).drive(5, kmh = 0).hit(12f, 100).drive(60, kmh = 0)
        assertEquals(Do.Dismiss(Why.TooSlow), car.wanted.last())
        assertFalse(car.crashed)
    }

    @Test
    fun `without satellites a phone that lies still says that the car stands`() {
        val car = Car().drive(60, kmh = 60).hit(12f, 100).drive(40, kmh = 0, satellites = false, tremble = 0.05f)
        assertTrue(car.crashed)
    }

    @Test
    fun `without satellites a phone that trembles says nothing, and after a minute it is over`() {
        val car = Car().drive(60, kmh = 60)
        val at = car.now
        car.hit(12f, 100).drive(90, kmh = 0, satellites = false, tremble = 0.5f)
        assertEquals(Do.Dismiss(Why.Unclear), car.wanted.last())
        assertTrue(car.heard.last().first - at in 60_000..66_000)
    }

    @Test
    fun `in a tunnel the speed from before counts, but not for ever`() {
        val short = Car().drive(60, kmh = 60).drive(40, kmh = 60, satellites = false)
        assertTrue(short.hit(12f, 100).drive(40, kmh = 0, satellites = false, tremble = 0.05f).crashed)
        val long = Car().drive(60, kmh = 60).drive(70, kmh = 60, satellites = false)
        long.hit(12f, 100).drive(40, kmh = 0, satellites = false, tremble = 0.05f)
        assertEquals(Do.Dismiss(Why.NoSpeed), long.wanted.last())
    }

    @Test
    fun `a phone that fell has to be hit harder`() {
        assertTrue(Car().drive(60, kmh = 60).hit(6f, 70).drive(40, kmh = 0).crashed)
        assertTrue(Car().drive(60, kmh = 60).falls(250).hit(6f, 70).drive(40, kmh = 0).heard.isEmpty())
        assertTrue(Car().drive(60, kmh = 60).falls(250).hit(12f, 100).drive(50, kmh = 0).crashed)
    }

    @Test
    fun `shaking a phone is no crash`() {
        val car = Car(Sensitivity.High).drive(60, kmh = 60).shake(4).drive(60, kmh = 0)
        assertEquals(Do.Dismiss(Why.Shaken), car.wanted.last())
        assertEquals(2, car.heard.size)
    }

    @Test
    fun `after an impact that was none only a hard one counts for a minute`() {
        val car = Car().drive(60, kmh = 60).hit(6f, 70).drive(20, kmh = 60)
        assertEquals(Do.Dismiss(Why.DrivesOn), car.wanted.last())
        assertEquals(2, car.hit(6f, 70).drive(50, kmh = 60).heard.size)
        assertIs<Do.StayAwake>(car.hit(6f, 70).wanted.last())
    }

    @Test
    fun `several impacts of one accident are one`() {
        val car = Car().drive(60, kmh = 80).hit(6f, 70).drive(3, kmh = 60).hit(12f, 100).drive(40, kmh = 0)
        assertEquals(1, car.wanted.count { it == Do.Crash })
        assertEquals(0, car.wanted.count { it is Do.Dismiss })
    }

    @Test
    fun `asks once and then not again for ten minutes`() {
        val car = Car().drive(60, kmh = 60).hit(12f, 100).drive(40, kmh = 0).drive(60, kmh = 60)
        car.hit(12f, 100).drive(40, kmh = 0)
        assertEquals(1, car.wanted.count { it == Do.Crash })
        car.drive(480, kmh = 60).hit(12f, 100).drive(40, kmh = 0)
        assertEquals(2, car.wanted.count { it == Do.Crash })
    }

    @Test
    fun `knows the levels by the names of the server`() {
        val levels = listOf("low", "normal", "high", "whatever").map { Sensitivity.of(it) }
        assertEquals(listOf(Sensitivity.Low, Sensitivity.Normal, Sensitivity.High, Sensitivity.Normal), levels)
    }

    @Test
    fun `a sensor that ends at 2 g is not good enough`() {
        assertFalse(CrashDetector.canJudge(2 * G))
        assertTrue(CrashDetector.canJudge(39.2f))
    }
}
