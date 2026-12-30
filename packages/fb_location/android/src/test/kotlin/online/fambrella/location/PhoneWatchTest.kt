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

    // ------------------------------------------------------------------ use

    private val use = UseWatch()
    private val open = UseWatch.Look(darkAfterMs = 30_000)
    private val locked = open.copy(isLocked = true)
    private val safe = open.copy(isSecure = true)

    /** The minutes in which somebody who looks every minute sees a person. */
    private fun UseWatch.usedIn(minutes: IntRange, look: (Int) -> UseWatch.Look) =
        minutes.filter { isUsed(it * 60_000L, look(it)) }

    @Test
    fun `a person takes the phone and unlocks it`() {
        use.onScreenOff()
        use.onScreenOn(0, isLocked = true)
        assertTrue(use.isOpened(2_000, open))
        assertFalse(use.isOpened(2_100, open), "Android tells it twice")
        assertFalse(use.isOpen, "nobody has to look any more")
        use.onScreenOff()
        use.onScreenOn(300_000, isLocked = true)
        assertTrue(use.isOpened(302_000, open), "the next time counts again")
    }

    @Test
    fun `when Android does not tell that the phone was unlocked, a look at the lock shows it`() {
        use.onScreenOn(0, isLocked = true)
        assertFalse(use.isUsed(0, locked))
        assertTrue(use.isUsed(60_000, open))
        assertFalse(use.isOpened(61_000, open), "that is the same one")
    }

    @Test
    fun `a screen that comes on by itself is no person`() {
        // The charger, a message, a touch in the pocket.
        use.onScreenOn(0, isLocked = true)
        assertEquals(emptyList(), use.usedIn(0..30) { locked })
        use.onScreenOff()
        use.onScreenOn(0, isLocked = false)
        assertFalse(use.isUsed(1_000, open), "no lock screen, and dark again after half a minute")
        use.onScreenOff()
        assertFalse(use.isUsed(200_000, open))
    }

    @Test
    fun `an unlocked phone that stays lit all afternoon counts once, it may be a film`() {
        use.onScreenOn(0, isLocked = true)
        assertTrue(use.isOpened(2_000, safe))
        assertEquals(emptyList(), use.usedIn(1..300) { safe })
    }

    @Test
    fun `without a lock screen only a screen that stays lit longer than by itself is a person`() {
        use.onScreenOff()
        use.onScreenOn(0, isLocked = false)
        assertFalse(use.isOpened(1_000, open), "any message may have lit it")
        assertEquals(listOf(3), use.usedIn(0..200) { open })
    }

    @Test
    fun `a screen that never goes dark says nothing`() {
        use.onScreenOn(0, isLocked = false)
        assertEquals(emptyList(), use.usedIn(0..600) { open.copy(darkAfterMs = Int.MAX_VALUE.toLong()) })
        assertEquals(emptyList(), use.usedIn(601..1200) { open.copy(staysLit = true) }, "set to stay awake while charging")
    }

    @Test
    fun `an alarm clock or a caller lights the screen, and nobody is there`() {
        for (sound in listOf(open.copy(isRinging = true), open.copy(isPlaying = true))) {
            val use = UseWatch()
            use.onScreenOn(0, isLocked = false)
            assertEquals(emptyList(), use.usedIn(0..12) { if (it <= 10) sound else open })
            use.onScreenOff()
        }
    }

    @Test
    fun `an alarm clock may push the lock screen aside`() {
        use.onScreenOn(0, isLocked = true)
        assertFalse(use.isOpened(500, open.copy(isRinging = true)))
        assertFalse(use.isUsed(600, open.copy(isRinging = true)))
        use.onScreenOff()
        use.onScreenOn(100_000, isLocked = true)
        assertFalse(use.isOpened(100_500, open.copy(isPlaying = true)), "one that plays a song")
        use.onScreenOff()
        use.onScreenOn(200_000, isLocked = true)
        assertTrue(use.isOpened(200_500, safe.copy(isPlaying = true)), "but it does not know the code")
    }

    @Test
    fun `a reminder of another app pushes a lock without a code aside, before its sound begins`() {
        use.onScreenOn(0, isLocked = true)
        assertFalse(use.isOpened(400, open))
        assertEquals(emptyList(), use.usedIn(1..10) { open.copy(isPlaying = it < 10) })
        use.onScreenOff()
        use.onScreenOn(700_000, isLocked = true)
        assertTrue(use.isOpened(701_200, open), "nobody swipes that fast, but a second later it is a person")
    }

    @Test
    fun `a call is no person, because a phone may answer by itself`() {
        val call = locked.copy(isPlaying = true)
        use.onScreenOn(0, isLocked = true)
        assertEquals(emptyList(), use.usedIn(0..1) { call.copy(isRinging = true) })
        assertEquals(emptyList(), use.usedIn(2..30) { call })
        use.onScreenOff()
        use.onScreenOn(0, isLocked = false)
        assertEquals(emptyList(), use.usedIn(0..30) { open.copy(isPlaying = true) }, "without a lock screen neither")
    }

    @Test
    fun `an alert that switches the screen on is no person`() {
        use.onScreenOff()
        use.onAlert(1_000)
        use.onScreenOn(1_100, isLocked = true)
        assertFalse(use.isOpened(1_500, open))
        use.onScreenOff()
        use.onScreenOn(119_000, isLocked = true)
        assertTrue(use.isOpened(120_000, open), "later it is one again")
    }

    @Test
    fun `our question keeps the screen lit for as long as nobody answers, and must not answer itself`() {
        for (isLocked in listOf(true, false)) {
            val use = UseWatch()
            use.onScreenOff()
            use.onAlert(0)
            use.onScreenOn(500, isLocked)
            val seen = use.usedIn(0..32) { open.copy(isLocked = isLocked, isOurs = it <= 30, isRinging = it in 5..10) }
            assertEquals(emptyList(), seen, "with a lock screen: $isLocked")
        }
    }

    @Test
    fun `we may hear of our own alert only after the screen came on`() {
        use.onScreenOff()
        use.onScreenOn(1_000, isLocked = true)
        use.onAlert(1_800)
        assertFalse(use.isOpened(2_500, open))
    }

    @Test
    fun `whoever opens the phone with a finger before the screen is on is a person`() {
        use.onScreenOff()
        assertTrue(use.isOpened(1_000, safe))
        use.onScreenOn(1_100, isLocked = false)
        use.onScreenOff()
        use.onAlert(200_000)
        assertFalse(use.isOpened(203_000, safe), "our alert may open a phone that trusts its surroundings")
    }

    @Test
    fun `an alert while somebody unlocks the phone changes nothing`() {
        use.onScreenOff()
        use.onScreenOn(0, isLocked = true)
        use.onAlert(30_000)
        assertTrue(use.isOpened(31_000, open))
    }
}
