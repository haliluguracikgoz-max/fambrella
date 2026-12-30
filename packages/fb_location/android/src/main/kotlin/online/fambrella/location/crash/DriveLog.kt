package online.fambrella.location.crash

import kotlin.math.abs
import online.fambrella.location.Fix

/**
 * How fast the phone has travelled in the last two minutes, and how far the ride has gone.
 *
 * A speed that nobody measured is unknown and never zero: in a tunnel, under a seat and in the seconds after an impact
 * there are no satellites.
 */
internal class DriveLog {
    private val fixes = ArrayDeque<Fix>()

    /** Where the ride began: the first position at more than walking pace. */
    private var start: Fix? = null
    private var lastDrive = 0L

    /**
     * Whether the ride has gone far enough to be one. A car is there within a minute. A roller coaster and a go-kart
     * have everything else a crash has, but they stay close to where they began.
     */
    var isUnderway = false
        private set

    /** The time of the newest position. */
    var heardUntil = Long.MIN_VALUE
        private set

    fun add(fix: Fix) {
        // Two sources can overtake each other, so it is sorted in.
        val place = fixes.indexOfLast { it.at <= fix.at } + 1
        if (fix.mock || place == 0 && fixes.isNotEmpty() || place > 0 && fixes[place - 1].at == fix.at) return
        fixes.add(place, fix)
        heardUntil = maxOf(heardUntil, fix.at)
        while (fixes.first().at < heardUntil - KEEP_MS) fixes.removeFirst()
        if (fix.at - lastDrive > OVER_MS) {
            start = null
            isUnderway = false
        }
        if ((fix.trueSpeed ?: 0f) * 3.6f <= Rules.STOP_KMH) return
        lastDrive = fix.at
        val from = start ?: fix.also { start = it }
        if ((from to fix) - from.accuracy - fix.accuracy >= FAR_M) isUnderway = true
    }

    /**
     * The speed with which it came to [at], in km/h: the highest of the last three seconds, because the satellites are
     * late and the driver may have braked. When nothing was measured then, as in a tunnel, the last one before that
     * counts for a minute. Null when that is unknown too.
     */
    fun speedBefore(at: Long): Float? {
        val known = fixes.filter { it.at <= at && it.at >= at - TUNNEL_MS && it.trueSpeed != null }
        val just = known.filter { it.at >= at - JUST_NOW_MS }
        return just.maxOfOrNull { it.kmh } ?: known.lastOrNull()?.kmh
    }

    /** The speed at a moment in km/h, or null when nobody measured it around then. */
    fun speedAt(at: Long): Float? {
        val before = fixes.lastOrNull { it.at <= at && it.at > at - NEAR_MS && it.trueSpeed != null }
        val after = fixes.firstOrNull { it.at >= at && it.at < at + NEAR_MS && it.trueSpeed != null }
        if (before != null && after != null && after.at > before.at) {
            // Fast before a long gap and slow after it: nobody knows when that changed.
            val isKnown = after.at - before.at <= DENSE_MS || abs(after.kmh - before.kmh) <= Rules.STOP_KMH
            if (isKnown) return before.kmh + (after.kmh - before.kmh) * (at - before.at) / (after.at - before.at)
        }
        val nearest = listOfNotNull(before, after).minByOrNull { abs(it.at - at) }
        return nearest?.takeIf { abs(it.at - at) <= TOUCHING_MS }?.kmh
    }

    /** True when the positions alone say that the phone has travelled between two moments, without a measured speed. */
    fun travelled(from: Long, to: Long): Boolean {
        val first = fixes.firstOrNull { it.at in from..to } ?: return false
        val last = fixes.lastOrNull { it.at in from..to } ?: return false
        return (first to last) - first.accuracy - last.accuracy >= AWAY_M
    }

    private val Fix.kmh: Float get() = trueSpeed!! * 3.6f

    private companion object {
        const val FAR_M = 500.0

        /** After standing for this long the next ride begins, for example at the theme park the car has driven to. */
        const val OVER_MS = 5 * 60_000L

        /** Enough for the minute before an impact and the one after it. */
        const val KEEP_MS = 130_000L

        /** Long enough for old phones, which are two seconds late, and too short for a car that has been parked. */
        const val JUST_NOW_MS = 3_000L

        /** Longer than most tunnels take, short enough that a car has hardly changed its speed for good. */
        const val TUNNEL_MS = 60_000L

        /** Positions further away than this say nothing about a moment. Some phones send one only every ten seconds. */
        const val NEAR_MS = 12_000L

        /** Between two positions this close to each other the speed changed evenly. */
        const val DENSE_MS = 3_500L

        /** How long a single speed is good for when none comes after it. */
        const val TOUCHING_MS = 1_500L

        /** After an accident nobody carries the phone this far within a minute. */
        const val AWAY_M = 100.0
    }
}
