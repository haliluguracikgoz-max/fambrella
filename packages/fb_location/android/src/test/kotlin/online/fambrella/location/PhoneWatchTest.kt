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

    /** The seconds in which a person is seen by whoever looks as often as it wants. */
    private fun UseWatch.usedIn(from: Int, until: Int, look: (Int) -> UseWatch.Look): List<Int> {
        val seen = ArrayList<Int>()
        var now = from * 1000L
        while (isOpen && now <= until * 1000L) {
            val second = (now / 1000).toInt()
            if (isUsed(now, look(second))) seen += second
            now += nextLookIn(now)
        }
        return seen
    }

    /** The screen came on and the lock screen was seen. */
    private fun UseWatch.showsLock(now: Long, look: UseWatch.Look = locked) {
        onScreenOn(now)
        assertFalse(isUsed(now, look))
        assertFalse(isUsed(now + nextLookIn(now), look))
    }

    @Test
    fun `a person takes the phone and unlocks it`() {
        use.showsLock(0)
        assertTrue(use.isOpened(2_000, open))
        assertFalse(use.isOpened(2_100, open), "Android tells it twice")
        assertFalse(use.isOpen, "nobody has to look any more")
        use.onScreenOff()
        use.showsLock(300_000)
        assertTrue(use.isOpened(302_000, open), "the next time counts again")
    }

    @Test
    fun `when Android does not tell that the phone was unlocked, a look at the lock shows it`() {
        use.onScreenOn(0)
        assertEquals(listOf(61), use.usedIn(0, 300) { if (it < 5) locked else open })
        assertFalse(use.isOpened(62_000, open), "that is the same one")
    }

    @Test
    fun `a screen that comes on by itself is no person`() {
        // The charger, a message, a touch in the pocket.
        use.onScreenOn(0)
        assertEquals(emptyList(), use.usedIn(0, 1800) { locked })
    }

    @Test
    fun `without a lock screen Android calls every light an unlocking`() {
        // As seen on Android 16: it says so a moment before the screen is on, and for a moment there seems to be a lock.
        var now = 0L
        repeat(5) {
            assertFalse(use.isOpened(now, open))
            use.onScreenOn(now + 2)
            assertFalse(use.isUsed(now + 2, locked))
            assertFalse(use.isUsed(now + 1_002, open))
            assertFalse(use.isUsed(now + 61_002, open.copy(darkAfterMs = 120_000)), "lit for two minutes")
            use.onScreenOff()
            now += 200_000
        }
    }

    @Test
    fun `whoever takes the lock screen away in the settings is not taken for a person at every light`() {
        use.showsLock(0)
        use.onScreenOff()
        assertFalse(use.isOpened(100_000, open))
    }

    @Test
    fun `an unlocked phone that stays lit all afternoon counts once, it may be a film`() {
        use.showsLock(0, safe.copy(isLocked = true, needsCode = true))
        assertTrue(use.isOpened(2_000, safe))
        assertFalse(use.isOpen)
        assertFalse(use.isUsed(3_600_000, safe))
    }

    @Test
    fun `without a lock screen only a screen that stays lit longer than by itself is a person`() {
        use.onScreenOn(0)
        assertEquals(listOf(121), use.usedIn(0, 12_000) { open })
    }

    @Test
    fun `a screen that never goes dark says nothing`() {
        use.onScreenOn(0)
        assertEquals(emptyList(), use.usedIn(0, 36_000) { open.copy(darkAfterMs = Int.MAX_VALUE.toLong()) })
        assertEquals(emptyList(), use.usedIn(36_001, 72_000) { open.copy(staysLit = true) }, "set to stay awake while charging")
    }

    @Test
    fun `an alarm clock or a caller lights the screen, and nobody is there`() {
        for (sound in listOf(open.copy(isRinging = true), open.copy(isPlaying = true))) {
            val use = UseWatch()
            use.onScreenOn(0)
            assertEquals(emptyList(), use.usedIn(0, 719) { if (it <= 600) sound else open })
        }
    }

    @Test
    fun `an alarm clock may push the lock screen aside`() {
        use.showsLock(0)
        assertFalse(use.isOpened(2_000, open.copy(isRinging = true)))
        use.onScreenOff()
        use.showsLock(100_000)
        assertFalse(use.isOpened(102_000, open.copy(isPlaying = true)), "one that plays a song")
        use.onScreenOff()
        use.showsLock(200_000, safe.copy(isLocked = true, needsCode = true))
        assertTrue(use.isOpened(202_000, safe.copy(isPlaying = true)), "but it does not know the code")
    }

    @Test
    fun `a reminder of another app pushes a lock without a code aside, before its sound begins`() {
        use.onScreenOn(0)
        assertFalse(use.isUsed(0, locked))
        assertFalse(use.isOpened(400, open))
        assertEquals(emptyList(), use.usedIn(1, 600) { open.copy(isPlaying = it < 590) })
    }

    @Test
    fun `at home a phone may trust its surroundings, and then any app can push the lock screen aside`() {
        // Seen in the dark, when the server was heard.
        assertFalse(use.isUsed(0, safe.copy(isLocked = true, needsCode = false)))
        use.onScreenOn(100_000)
        assertFalse(use.isOpened(100_300, safe))
        use.onScreenOff()
        use.showsLock(200_000, safe.copy(isLocked = true))
        assertTrue(use.isOpened(203_000, safe), "a hand is slower, and that counts")
        use.onScreenOff()
        assertFalse(use.isUsed(400_000, safe.copy(isLocked = true, needsCode = true)), "away from home")
        assertTrue(use.isOpened(500_000, safe), "a finger")
    }

    @Test
    fun `a call is no person, because a phone may answer by itself`() {
        val call = locked.copy(isPlaying = true)
        use.onScreenOn(0)
        assertEquals(emptyList(), use.usedIn(0, 1800) { if (it < 60) call.copy(isRinging = true) else call })
        use.onScreenOff()
        use.onScreenOn(0)
        assertEquals(emptyList(), use.usedIn(0, 1800) { open.copy(isPlaying = true) }, "without a lock screen neither")
    }

    @Test
    fun `an alert that switches the screen on is no person`() {
        use.onAlert(1_000)
        use.showsLock(1_100)
        assertFalse(use.isOpened(3_000, open))
        use.onScreenOff()
        use.showsLock(119_000)
        assertTrue(use.isOpened(121_000, open), "later it is one again")
    }

    @Test
    fun `our question keeps the screen lit for as long as nobody answers, and must not answer itself`() {
        for (isLocked in listOf(true, false)) {
            val use = UseWatch()
            use.onAlert(0)
            use.onScreenOn(500)
            val seen = use.usedIn(0, 1919) { open.copy(isLocked = isLocked, isOurs = it <= 1800, isRinging = it in 300..600) }
            assertEquals(emptyList(), seen, "with a lock screen: $isLocked")
        }
    }

    @Test
    fun `we may hear of our own alert only after the screen came on`() {
        use.showsLock(1_000)
        use.onAlert(2_100)
        assertFalse(use.isOpened(2_500, open))
    }

    @Test
    fun `whoever opens the phone with a finger before the screen is on is a person`() {
        assertTrue(use.isOpened(1_000, safe))
        use.onScreenOn(1_100)
        use.onScreenOff()
        use.onAlert(200_000)
        assertFalse(use.isOpened(203_000, safe), "an alert of ours came just before")
    }

    @Test
    fun `an alert while somebody unlocks the phone changes nothing`() {
        use.showsLock(0)
        use.onAlert(30_000)
        assertTrue(use.isOpened(31_000, open))
    }
}
