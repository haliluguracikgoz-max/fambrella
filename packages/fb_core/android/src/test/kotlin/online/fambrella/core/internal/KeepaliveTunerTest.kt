package online.fambrella.core.internal

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import online.fambrella.core.NetworkKind.Cellular
import online.fambrella.core.NetworkKind.Wifi
import online.fambrella.core.internal.link.KeepaliveTuner
import online.fambrella.core.internal.link.KeepaliveTuner.Learned

class KeepaliveTunerTest {
    private val day = 24 * 3600_000L

    @Test
    fun `goes up step by step to eight minutes and not further`() {
        val tuner = KeepaliveTuner()
        val steps = mutableListOf(tuner.ask(Wifi))
        repeat(60) { if (tuner.survived(Wifi, tuner.ask(Wifi).toLong(), 0)) steps += tuner.ask(Wifi) }
        assertEquals(listOf(240, 300, 360, 420, 480), steps)
        assertEquals(240, tuner.ask(Cellular))
    }

    @Test
    fun `short silences prove nothing`() {
        val tuner = KeepaliveTuner()
        repeat(50) { assertFalse(tuner.survived(Wifi, 100, 0)) }
    }

    @Test
    fun `goes back after a dead line and does not try the same again for a week`() {
        val tuner = KeepaliveTuner(mapOf(Cellular to Learned(480)))
        tuner.died(Cellular, 0)
        assertEquals(420, tuner.ask(Cellular))
        repeat(20) { assertFalse(tuner.survived(Cellular, 420, day)) }
        assertTrue(tuner.survived(Cellular, 420, 8 * day))
        assertEquals(480, tuner.ask(Cellular))
    }

    @Test
    fun `never goes below a minute`() {
        val tuner = KeepaliveTuner()
        repeat(20) { tuner.died(Wifi, 0) }
        assertEquals(60, tuner.ask(Wifi))
    }

    @Test
    fun `survives a restart, and nonsense on disk does no harm`() {
        val learned = mapOf(Wifi to Learned(480), Cellular to Learned(300, 360, 1_800_000_000_000))
        assertEquals(learned, KeepaliveTuner.read(KeepaliveTuner.write(learned)))
        for (text in listOf(null, "", "x", "wifi", "wifi:", "wifi:7:0:0", "wifi:abc:1:1", "wifi:600:0:0", ":::", "warp:240:0:0")) {
            assertTrue(KeepaliveTuner.read(text).isEmpty(), "$text")
        }
        assertEquals(mapOf(Wifi to Learned(300)), KeepaliveTuner.read("wifi:300"))
    }
}
