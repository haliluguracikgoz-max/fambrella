package online.fambrella.location

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class PhoneWatchTest {
    // ------------------------------------------------------------------ battery

    private fun BatteryWatch.told(charging: Boolean = false, vararg levels: Int) =
        levels.filter { isNews(it, charging, alertPct = 15) }

    @Test
    fun `a low battery is told once, and once more shortly before the end`() {
        val watch = BatteryWatch()
        assertEquals(listOf(15, 3), watch.told(levels = intArrayOf(40, 16, 15, 14, 9, 4, 3, 2, 1)))
    }

    @Test
    fun `a battery that recovers by itself for a moment is no new discharge`() {
        val watch = BatteryWatch()
        assertEquals(listOf(14), watch.told(levels = intArrayOf(14, 17, 18, 15, 13)))
        assertEquals(emptyList(), watch.told(charging = true, 13, 30))
        assertEquals(listOf(15), watch.told(levels = intArrayOf(29, 15)))
    }

    @Test
    fun `on the charger nobody has to worry`() {
        assertEquals(emptyList(), BatteryWatch().told(charging = true, 9, 3, 1))
    }

    // ------------------------------------------------------------------ unlock

    private val unlocks = UnlockWatch()

    @Test
    fun `a person takes the phone and unlocks it`() {
        unlocks.onScreenOff()
        unlocks.onScreenOn(0, isLocked = true)
        assertTrue(unlocks.isPerson(1_000, isSecure = false))
        assertFalse(unlocks.isPerson(1_100, isSecure = false), "Android tells it twice")
    }

    @Test
    fun `without a lock screen the screen alone proves nothing`() {
        unlocks.onScreenOff()
        unlocks.onScreenOn(0, isLocked = false)
        assertFalse(unlocks.isPerson(1_000, isSecure = false))
    }

    @Test
    fun `an alert that switches the screen on is no person`() {
        unlocks.onScreenOff()
        unlocks.onAlert(1_000)
        unlocks.onScreenOn(1_100, isLocked = true)
        assertFalse(unlocks.isPerson(1_500, isSecure = false))
        unlocks.onScreenOff()
        unlocks.onScreenOn(119_000, isLocked = true)
        assertTrue(unlocks.isPerson(120_000, isSecure = false), "later it is one again")
    }

    @Test
    fun `we may hear of our own alert only after the screen came on`() {
        unlocks.onScreenOff()
        unlocks.onScreenOn(1_000, isLocked = true)
        unlocks.onAlert(1_800)
        assertFalse(unlocks.isPerson(2_500, isSecure = false))
    }

    @Test
    fun `whoever opens the phone with a finger before the screen is on is a person`() {
        unlocks.onScreenOff()
        assertTrue(unlocks.isPerson(1_000, isSecure = true))
        unlocks.onScreenOn(1_100, isLocked = false)
        unlocks.onScreenOff()
        unlocks.onAlert(200_000)
        assertFalse(unlocks.isPerson(203_000, isSecure = true), "our alert may open a phone that trusts its surroundings")
    }

    @Test
    fun `an alert while somebody uses the phone changes nothing`() {
        unlocks.onScreenOff()
        unlocks.onScreenOn(0, isLocked = true)
        unlocks.onAlert(30_000)
        assertTrue(unlocks.isPerson(31_000, isSecure = false))
    }
}
