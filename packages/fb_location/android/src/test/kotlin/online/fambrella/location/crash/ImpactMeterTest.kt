package online.fambrella.location.crash

import kotlin.math.PI
import kotlin.math.sin
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.Test

private const val G = ImpactMeter.G

class ImpactMeterTest {
    private val meter = ImpactMeter(range = 8 * G)
    private var ns = 5_000_000_000L

    /** Reads for some time, the phone flat on its back unless told otherwise. True if there is something to look at. */
    private fun read(millis: Int, every: Int = 10, z: (Int) -> Float = { G }, x: (Int) -> Float = { 0f }): Boolean {
        var isHit = false
        for (t in 0 until millis step every) {
            ns += every * 1_000_000L
            isHit = meter.add(ns, x(t), 0f, z(t)) || isHit
        }
        return isHit
    }

    /** A push that comes and goes within 100 ms, as in a crash. */
    private fun push(g: Float): (Int) -> Float = { g * G * sin(PI * it / 100).toFloat() }

    @Test
    fun `measures how hard an impact is, how long it lasts and how much speed it takes`() {
        assertFalse(read(5000))
        assertTrue(read(100, x = push(10f)))
        assertEquals(10f, meter.peakG, 0.1f)
        assertEquals(90f, meter.hardMs, 1f)
        assertEquals(22.3f, meter.changeKmh, 0.2f)
    }

    @Test
    fun `it does not matter how the phone lies`() {
        read(5000, z = { 0f }, x = { -G })
        read(100, z = push(10f), x = { -G })
        assertEquals(10f, meter.peakG, 0.1f)
        assertEquals(22.3f, meter.changeKmh, 0.2f)
    }

    @Test
    fun `counts time and not readings`() {
        read(5000, every = 20)
        read(100, every = 20, x = push(10f))
        assertEquals(80f, meter.hardMs, 1f)
        assertEquals(21.7f, meter.changeKmh, 0.5f)
    }

    @Test
    fun `what was lost in a gap does not count`() {
        read(5000)
        ns += 130_000_000
        read(10, x = { 7 * G })
        assertEquals(7f, meter.peakG, 0.1f)
        assertTrue(meter.hardMs < 20)
    }

    @Test
    fun `a phone that is turned over is not hit, and down is down again soon`() {
        read(5000)
        read(1000, z = { -G })
        assertEquals(0f, meter.hardMs)
        read(2000, z = { -G })
        assertFalse(read(1000, z = { -G }))
    }

    @Test
    fun `remembers that the phone fell`() {
        read(5000)
        read(200, z = { 0f })
        read(50, x = push(8f))
        assertTrue(meter.fell)

        read(5000)
        read(80, z = { 0f })
        read(50, x = push(8f))
        assertFalse(meter.fell)
    }

    @Test
    fun `a fall is noticed even if most of its readings are lost`() {
        read(5000)
        ns += 140_000_000
        read(10, z = { 0f })
        read(50, x = push(8f))
        assertTrue(meter.fell)
    }

    @Test
    fun `at the limit it has to be one push and not a rattling`() {
        read(5000)
        read(60, x = { 8 * G })
        assertEquals(60f, meter.clippedMs, 1f)
        read(300, x = { if (it % 20 == 0) 8 * G else -8 * G })
        assertEquals(10f, meter.clippedMs, 1f)
        read(10)
        assertEquals(0f, meter.clippedMs)
    }

    @Test
    fun `shaking goes on and an impact does not`() {
        read(5000)
        read(700, x = { 12 * G * sin(it / 20.0).toFloat() })
        assertFalse(meter.isShaking)
        read(5000)
        read(2000, x = { 5 * G * sin(it / 40.0).toFloat() })
        assertTrue(meter.isShaking)
    }

    @Test
    fun `tells lying still from trembling, second by second, and unknown from both`() {
        val start = ns / 1_000_000
        read(3000, z = { if (it % 20 == 0) G + 0.1f else G - 0.1f })
        read(3000, z = { if (it % 20 == 0) G + 0.5f else G - 0.5f })
        assertEquals(true, meter.wasQuiet(start + 1500))
        assertEquals(false, meter.wasQuiet(start + 4500))
        assertNull(meter.wasQuiet(start + 9500))
        assertNull(meter.wasQuiet(start - 3000))
    }

    @Test
    fun `a reading that is not newer than the last one is left out`() {
        read(5000)
        val until = meter.heardUntil
        assertFalse(meter.add(ns, 8 * G, 0f, 0f))
        assertFalse(meter.add(ns - 1_000_000_000, 8 * G, 0f, 0f))
        assertEquals(until, meter.heardUntil)
    }
}
