package online.fambrella.alert.ring

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import online.fambrella.alert.ui.Glass
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class TuneTest {
    @Test fun `every sound can be read, lasts a moment and joins without a click`() {
        for (tune in Tune.entries) {
            val pcm = Pcm.parse(Glass().context.resources.openRawResource(tune.sound).use { it.readBytes() })
            assertEquals(44_100, pcm.rate, "$tune")
            assertTrue(pcm.frames > pcm.rate, "$tune: ${pcm.frames}")
            fun at(i: Int) = pcm.bytes[i * 2].toInt() and 0xff or (pcm.bytes[i * 2 + 1].toInt() shl 8)
            fun step(i: Int) = kotlin.math.abs(at(i) - at((i + 1) % pcm.frames))
            // From the end back to the beginning it moves no further than anywhere else in it.
            assertTrue(step(pcm.frames - 1) <= (0 until pcm.frames - 1).maxOf(::step), "$tune: it would click")
            assertEquals(pcm.bytes.size + 44_100 * 2, pcm.padded(1000).bytes.size)
        }
    }

    @Test fun `the siren after a crash starts quietly and is at full volume after fifteen seconds`() {
        assertEquals(0.25f, Tune.rise(0))
        assertTrue(Tune.rise(7_500) in 0.6f..0.65f)
        assertEquals(1f, Tune.rise(15_000))
        assertEquals(1f, Tune.rise(60_000))
    }

    /** Light and vibration that is faster than three times a second can cause a fit. */
    @Test fun `no rhythm is faster than three times a second`() {
        for (tune in Tune.entries) {
            val beats = tune.rhythm.drop(1).filterIndexed { i, _ -> i % 2 == 0 }.size
            assertTrue(beats * 1000f / tune.rhythm.sum() <= 3f, "$tune")
        }
    }
}
