package online.fambrella.widget

import java.time.Duration
import java.time.Instant

/** Decisions without Android types, so that they can be tested on the PC. */
internal object WidgetRules {
    /** Age of the data in whole minutes; never negative, also when the clocks disagree. */
    fun ageMinutes(updatedAt: Instant?, now: Instant): Long? =
        updatedAt?.let { Duration.between(it, now).toMinutes().coerceAtLeast(0) }
}
