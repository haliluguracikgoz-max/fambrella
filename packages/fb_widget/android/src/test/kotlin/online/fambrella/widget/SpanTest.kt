package online.fambrella.widget

import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.Test

class SpanTest {
    private val from = Instant.parse("2026-12-30T08:00:00Z")

    private fun after(minutes: Long) = Span.between(from, from.plus(Duration.ofMinutes(minutes)))

    @Test
    fun `five minutes, an hour and a day are the steps`() {
        assertEquals(Span(Span.Unit.Now, 0), after(4))
        assertEquals(Span(Span.Unit.Minutes, 5), after(5))
        assertEquals(Span(Span.Unit.Minutes, 55), after(59))
        assertEquals(Span(Span.Unit.Hours, 1), after(60))
        assertEquals(Span(Span.Unit.Hours, 23), after(24 * 60 - 1))
        assertEquals(Span(Span.Unit.Days, 1), after(24 * 60))
        assertEquals(Span(Span.Unit.Days, 9), after(9 * 24 * 60 + 5))
    }

    @Test
    fun `a clock that is ahead counts as now`() {
        assertEquals(Span(Span.Unit.Now, 0), after(-90))
    }

    @Test
    fun `the next change is neither missed nor awaited too early`() {
        for (minutes in listOf(-90L, -1, 0, 4, 5, 6, 59, 60, 61, 119, 23 * 60 + 59L, 24 * 60, 3 * 24 * 60 + 7)) {
            val now = from.plus(Duration.ofMinutes(minutes)).plusSeconds(20)
            val next = Span.next(from, now)
            assertTrue(next > now, "after $minutes min")
            assertEquals(Span.between(from, now), Span.between(from, next.minusMillis(1)), "just before it, after $minutes min")
            assertNotEquals(Span.between(from, now), Span.between(from, next), "at it, after $minutes min")
        }
    }

    @Test
    fun `a picture is drawn again at the first of its changes`() {
        val clock = Clockwork(from.plus(Duration.ofMinutes(62)))
        assertNull(clock.next)
        clock.span(from)
        assertEquals(from.plus(Duration.ofMinutes(120)), clock.next)
        assertFalse(clock.past(from.plus(Duration.ofMinutes(70))))
        assertEquals(from.plus(Duration.ofMinutes(70)), clock.next)
        assertTrue(clock.past(from))
        clock.span(from.plus(Duration.ofMinutes(1)))
        assertEquals(from.plus(Duration.ofMinutes(70)), clock.next)
    }
}
