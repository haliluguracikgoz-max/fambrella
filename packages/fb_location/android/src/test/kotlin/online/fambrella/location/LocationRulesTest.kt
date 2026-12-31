package online.fambrella.location

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class LocationRulesTest {
    private val shared = Situation(
        isSignedIn = true,
        isTracked = true,
        viewers = 3,
        mayExactly = true,
        mayRoughly = true,
        mayAlways = true,
    )

    @Test
    fun `runs while somebody may look and Android allows it`() {
        assertTrue(shared.isWanted)
        assertEquals(Line.Shared(3), shared.line)
        assertFalse(shared.copy(isTracked = false).isWanted)
        assertFalse(shared.copy(isSignedIn = false).isWanted)
        assertFalse(shared.copy(isPaused = true).isWanted)
        assertEquals(null, shared.copy(isTracked = false).line)
        assertEquals(null, shared.copy(isPaused = true).line)
    }

    @Test
    fun `an SOS needs the position whatever is switched off`() {
        val alone = shared.copy(isTracked = false, viewers = 0)
        assertTrue(alone.copy(hasSos = true).isWanted)
        assertTrue(alone.copy(isLive = true).isWanted)
        assertFalse(alone.copy(hasSos = true, mayExactly = false, mayRoughly = false).isWanted)
    }

    @Test
    fun `when the licence has ended nothing works but an own SOS`() {
        // Nobody should send this configuration, but the phone has to be right on its own.
        val off = shared.copy(isOff = true, isLive = true, detectsCrashes = true)
        assertFalse(off.isWanted || off.isShared || off.isAttended || off.isInUse)
        assertEquals(null, off.line)
        assertEquals(Outlook(), Outlook.of(off, isMoving = true, isServiceRunning = true))
        val calling = off.copy(hasSos = true)
        assertTrue(calling.isWanted && calling.isShared && calling.isAttended && !calling.isInUse)
        assertEquals(Line.Live, calling.line)
        assertFalse(calling.copy(isPaused = true).isWanted, "where even alarms are closed, the core says when it pauses")
        assertTrue(shared.isWanted && shared.isAttended && shared.isInUse, "and after paying everything is as before")
    }

    @Test
    fun `whoever signs out during an SOS is found until it is over, and sees nothing of it`() {
        // The configuration still says that somebody may look.
        val leaving = shared.copy(isLeaving = true, isLive = true, detectsCrashes = true)
        val calling = leaving.copy(hasSos = true)
        assertTrue(calling.isWanted && calling.isShared && !calling.isInUse)
        assertEquals(null, calling.line)
        assertEquals(Outlook(), Outlook.of(calling, isMoving = true, isServiceRunning = true))
        assertFalse(leaving.isWanted || leaving.isShared || leaving.isAttended)
    }

    @Test
    fun `crash detection alone needs the exact position and says that nobody sees it`() {
        val alone = shared.copy(isTracked = false, viewers = 0, detectsCrashes = true)
        assertTrue(alone.isWanted)
        assertFalse(alone.isShared)
        assertEquals(Line.CrashOnly, alone.line)
        assertFalse(alone.copy(mayExactly = false).isWanted)
        assertEquals(null, alone.copy(mayExactly = false).line)
    }

    @Test
    fun `says plainly what stands in the way`() {
        val none = shared.copy(mayExactly = false, mayRoughly = false, mayAlways = false)
        assertEquals(Obstacle.Permission to Line.NoPermission, none.obstacle to none.line)
        val off = shared.copy(isLocationOn = false)
        assertEquals(Obstacle.LocationOff to Line.SwitchedOff, off.obstacle to off.line)
        val open = shared.copy(mayAlways = false)
        assertEquals(Obstacle.BackgroundPermission to Line.OnlyOpen, open.obstacle to open.line)
        listOf(none, off, open).forEach { assertFalse(it.isWanted) }
    }

    @Test
    fun `every permission and the switch for location are worth telling, and nothing else is`() {
        val settings = listOf(
            shared.copy(mayExactly = false),
            shared.copy(mayRoughly = false),
            shared.copy(mayAlways = false),
            shared.copy(isLocationOn = false),
        )
        assertTrue(settings.all { it.allowed != shared.allowed })
        val others = shared.copy(viewers = 1, isLive = true, isAppVisible = true, isRunning = true, hasGoogle = false)
        assertEquals(shared.allowed, others.allowed)
    }

    @Test
    fun `what has begun while the app was open goes on after it`() {
        val open = shared.copy(mayAlways = false, isAppVisible = true)
        assertTrue(open.isWanted)
        assertTrue(open.copy(isAppVisible = false, isRunning = true).isWanted)
        assertFalse(open.copy(isAppVisible = false).isWanted, "but it cannot begin again by itself")
    }

    @Test
    fun `the line says who sees what`() {
        assertEquals(Line.Live, shared.copy(isLive = true).line)
        assertEquals(Line.Recorded, shared.copy(viewers = 0).line)
        assertEquals(Line.Recorded, shared.copy(viewers = 0, isLive = true).line)
        assertEquals(Line.SharedRoughly(3), shared.copy(mayExactly = false).line)
        assertEquals(Line.Live, shared.copy(isTracked = false, viewers = 0, hasSos = true).line)
    }

    @Test
    fun `the app shows how it goes, and why it does not`() {
        fun Situation.shown(isMoving: Boolean = false, isServiceRunning: Boolean = true) =
            Outlook.of(this, isMoving, isServiceRunning)
        assertEquals(Outlook("still"), shared.shown())
        assertEquals(Outlook("moving"), shared.shown(isMoving = true))
        assertEquals(Outlook("live"), shared.copy(isLive = true).shown(isMoving = true))
        assertEquals(Outlook("still", isApproximate = true), shared.copy(mayExactly = false).shown())
        assertEquals(Outlook("paused", "locationOff"), shared.copy(isLocationOn = false).shown())
        assertEquals(Outlook("paused", "service"), shared.shown(isServiceRunning = false))
        assertEquals(Outlook("off"), shared.copy(isTracked = false, detectsCrashes = true).shown())
        assertEquals("""{"mode":"paused","reason":"service","approximate":false}""", Outlook("paused", "service").toJson())
    }
}
