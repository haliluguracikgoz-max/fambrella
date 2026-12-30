package online.fambrella.location

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class DispatchTest {
    private val dispatch = Dispatch()

    @Test
    fun `on the way positions travel together every two minutes`() {
        assertEquals(null, dispatch.dueAt(isWatched = false))
        dispatch.onKept(10_000, urgent = false)
        dispatch.onKept(55_000, urgent = false)
        assertEquals(130_000, dispatch.dueAt(isWatched = false))
        dispatch.onSent(130_500, left = false)
        assertEquals(null, dispatch.dueAt(isWatched = false))
    }

    @Test
    fun `an arrival goes at once, and takes the others along`() {
        dispatch.onKept(10_000, urgent = false)
        dispatch.onKept(55_000, urgent = true)
        assertTrue(dispatch.dueAt(isWatched = false)!! <= 55_000)
    }

    @Test
    fun `with a word from the server everything goes that waits, and nothing when nothing waits`() {
        dispatch.onChance()
        assertEquals(null, dispatch.dueAt(isWatched = false))
        dispatch.onKept(10_000, urgent = false)
        dispatch.onChance()
        assertTrue(dispatch.dueAt(isWatched = false)!! <= 10_000)
    }

    @Test
    fun `what is left after a full batch follows at once`() {
        dispatch.onKept(0, urgent = false)
        dispatch.onSent(1_000, left = true)
        assertTrue(dispatch.dueAt(isWatched = false)!! <= 1_000)
    }

    @Test
    fun `without an answer it tries again more and more rarely`() {
        dispatch.onKept(0, urgent = true)
        var now = 0L
        val pauses = List(8) {
            dispatch.onFailed(now)
            val next = dispatch.dueAt(isWatched = false)!!
            ((next - now) / 1000).also { now = next }
        }
        assertEquals(listOf<Long>(5, 15, 30, 60, 120, 300, 300, 300), pauses)
        // Somebody waits. Being in a hurry alone does not bring the network back, a word from the server does.
        assertEquals(now - 300_000 + 10_000, dispatch.dueAt(isWatched = true))
        dispatch.onHurry()
        assertEquals(now, dispatch.dueAt(isWatched = false))
        dispatch.onChance()
        assertTrue(dispatch.dueAt(isWatched = false)!! <= now - 300_000)
    }

    @Test
    fun `whoever is watched says something at least twice a minute`() {
        dispatch.onSent(100_000, left = false)
        assertTrue(dispatch.dueAt(isWatched = true)!! - 100_000 < 30_000)
    }
}
