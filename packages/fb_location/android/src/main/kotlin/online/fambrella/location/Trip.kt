package online.fambrella.location

/**
 * One way from a resting place to the next: how fast it goes, and when it is over. It begins with [before], what was
 * seen while it was still unclear whether the phone has left, oldest first.
 */
internal class Trip(before: List<Fix>) {
    /** What was measured in the last minutes, after the beginning at most one in ten seconds. */
    private val seen = ArrayDeque<Fix>()
    private var fastAt: Long? = null

    /** How it goes on. */
    var motion = Motion.Unknown
        private set

    /** When the last position came. */
    var heardAt = 0L
        private set

    /** The last minutes, for the crash detector, which wants to know since when somebody drives. */
    val lately: List<Fix> get() = seen.toList()

    val last: Fix get() = seen.last()

    init {
        for (fix in before) {
            noticePace(fix)
            seen.addLast(fix)
        }
    }

    /** One more position. */
    fun follow(fix: Fix) {
        noticePace(fix)
        if (fix.at - seen.last().at >= SPACING_MS) seen.addLast(fix)
        while (seen.size > 1 && seen[1].at < fix.at - MEMORY_MS) seen.removeFirst()
    }

    private fun noticePace(fix: Fix) {
        heardAt = fix.at
        val speed = fix.trueSpeed ?: travelSpeed(seen.lastOrNull(), fix) ?: return
        val fast = fastAt
        if (speed >= FAST) {
            if (speed >= DRIVE || fast != null && fix.at - fast < FAST_AGAIN_MS) motion = Motion.Vehicle
            fastAt = fix.at
        } else if (motion != Motion.Vehicle || fast != null && fix.at - fast > PARKED_MS && walks(fix)) {
            motion = Motion.Walking
        }
    }

    /** Whether somebody walks on and on. In a queue of cars it is slow too, but it stops again and again. */
    private fun walks(fix: Fix): Boolean {
        val lately = seen.filter { fix.at - it.at <= WALK_MS } + fix
        return lately.size >= 4 && lately.count { it.isMoving } >= lately.size * 0.75
    }

    /** What the distance says when nobody has measured the speed. Careful, because positions jump. */
    private fun travelSpeed(before: Fix?, fix: Fix): Float? {
        if (before == null) return null
        val seconds = (fix.at - before.at) / 1000f
        if (seconds < 15) return null
        return (((before to fix) - before.accuracy - fix.accuracy) / seconds).toFloat().takeIf { it > 0 }
    }

    /** Whether it has been standing for a while where it is at [fix], for example at a stop or in a shop. */
    fun stands(fix: Fix): Boolean = !fix.isMoving && fix.at - standsSince(fix) >= STAND_MS

    private fun standsSince(fix: Fix): Long {
        var since = fix.at
        for (other in seen.asReversed()) {
            if (other to fix > (other.accuracy + fix.accuracy).coerceIn(SPOT_M, REST_VAGUE_M)) break
            since = other.at
        }
        return since
    }

    /** The place where it has been for [patienceMs], and since when. Null while it is still on its way. */
    fun restsAt(fix: Fix, patienceMs: Long): Rest? {
        // Positions may be a minute apart, so the first one has to be from before that time, or nearly.
        val first = seen.indexOfLast { it.at <= fix.at - patienceMs + SPACING_MS }
        if (first < 0) return null
        val lately = seen.drop(first)
        if (lately.size < 3) return null
        val middle = Geo.middle(lately)
        val isNear = { one: Fix -> Geo.metres(middle, one.spot) <= (one.accuracy * 1.2f).coerceIn(REST_M, REST_VAGUE_M) }
        // One in between may be wrong.
        if (!isNear(lately.first()) || !isNear(lately.last()) || lately.count(isNear) < lately.size * 0.8) return null
        // The last steps before a stop and the first ones after it are close by, but no part of it. Whoever walks up and
        // down all the time does rest here.
        val hasStepsAround = lately.first().isMoving || fix.isMoving
        if (hasStepsAround && lately.count { it.isMoving } * 2 <= lately.size) return null
        // They share most of their error, so the middle is hardly better than the best of them.
        val place = fix.atRest().copy(spot = middle, accuracy = lately.minOf { it.accuracy }.coerceAtLeast(10f))
        return Rest(place, lately.first().at, isSure = true)
    }

    companion object {
        /** Metres per second: too fast for a walk when it comes twice, and nothing but a vehicle. */
        const val FAST = 4.5f
        const val DRIVE = 7f

        const val FAST_AGAIN_MS = 60_000L
        const val PARKED_MS = 2 * 60_000L
        const val WALK_MS = 75_000L

        const val STAND_MS = 75_000L
        const val SPACING_MS = 10_000L
        const val MEMORY_MS = 7 * 60_000L

        /** Metres: the size of one spot, for a moment and for a rest. */
        const val SPOT_M = 25f
        const val REST_M = 45f
        const val REST_VAGUE_M = 120f
    }
}
