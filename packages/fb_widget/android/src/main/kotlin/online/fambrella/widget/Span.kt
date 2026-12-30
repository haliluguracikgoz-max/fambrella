package online.fambrella.widget

import java.time.Duration
import java.time.Instant

/**
 * A length of time in the steps the widgets speak in: five minutes, an hour, a day. A widget is glanced at, so coarse
 * steps are clear enough, and it has to be drawn far less often.
 */
internal data class Span(val unit: Unit, val n: Int) {
    enum class Unit { Now, Minutes, Hours, Days }

    companion object {
        private const val STEP = 5L

        /** The time between two moments. When the clocks disagree and [from] lies ahead, it counts as now. */
        fun between(from: Instant, to: Instant): Span {
            val minutes = Duration.between(from, to).toMinutes()
            return when {
                minutes < STEP -> Span(Unit.Now, 0)
                minutes < 60 -> Span(Unit.Minutes, (minutes / STEP * STEP).toInt())
                minutes < 24 * 60 -> Span(Unit.Hours, (minutes / 60).toInt())
                else -> Span(Unit.Days, (minutes / (24 * 60)).toInt())
            }
        }

        /** The moment after [now] at which [between] starts to read differently. */
        fun next(from: Instant, now: Instant): Instant {
            val minutes = Duration.between(from, now).toMinutes()
            val step = if (minutes < 60) STEP else if (minutes < 24 * 60) 60L else 24 * 60L
            return from.plus(Duration.ofMinutes((Math.floorDiv(minutes, step) + 1).coerceAtLeast(1) * step))
        }
    }
}

/** Measures times for one picture and remembers when the first of them will read differently. */
internal class Clockwork(val now: Instant) {
    /** When the picture has to be drawn again although nothing happened. Null when time changes nothing in it. */
    var next: Instant? = null
        private set

    fun span(from: Instant): Span {
        at(Span.next(from, now))
        return Span.between(from, now)
    }

    /** Whether [moment] has come. If not, the picture changes then. */
    fun past(moment: Instant): Boolean {
        if (now >= moment) return true
        at(moment)
        return false
    }

    private fun at(moment: Instant) {
        next = minOf(next ?: moment, moment)
    }
}
