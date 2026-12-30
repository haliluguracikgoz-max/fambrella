package online.fambrella.location

/**
 * Decides which measurements to believe.
 *
 * Phones are wrong in ways that repeat: an echo between houses, a Wi-Fi router that has moved to another town, the mast
 * on the other side of the river. Such a position would tell a family that somebody has left home at night. So a step
 * that nobody can make waits until it is confirmed, and a position that is only vague is dropped as long as it says
 * nothing new.
 */
internal class FixFilter {
    /** What became of a measurement. */
    enum class Verdict {
        /** Believable and new. */
        Good,

        /** Measured before the last one, or the same moment once more. */
        Old,

        /** So inexact that it says nothing. */
        Vague,

        /** Further away than anybody can have come. It counts once it is confirmed. */
        Leap,
    }

    private var last: Fix? = null
    private var suspect: Fix? = null

    /** Looks at a measurement. With [roughly] the person allows only the approximate position, and that is all there is. */
    fun judge(fix: Fix, roughly: Boolean = false): Verdict {
        if (!isOnEarth(fix)) return Verdict.Vague
        val before = last
        if (before != null && isOld(before, fix)) return Verdict.Old
        if (roughly) return believe(fix)
        if (fix.accuracy > MAST_M) return Verdict.Vague
        if (before == null) return believe(fix)
        // The circle around it reaches to where the phone was a moment ago: it may never have moved.
        val isRecent = fix.at - before.at < RECENT_MS
        if (fix.accuracy > VAGUE_M && isRecent && before to fix <= fix.accuracy + before.accuracy) return Verdict.Vague
        if (isPossible(before, fix)) return believe(fix)
        val other = suspect
        if (other == null || !isPossible(other, fix)) {
            suspect = fix
            return Verdict.Leap
        }
        return if (fix.at - other.at >= if (fix.isExact) EXACT_AGAIN_MS else AGAIN_MS) believe(fix) else Verdict.Leap
    }

    /** The phone is known to be at [here] at the moment, so whatever comes next has to be possible from there. */
    fun stay(here: Fix) {
        if (last.let { it == null || it.at < here.at }) believe(here)
    }

    private fun believe(fix: Fix): Verdict {
        last = fix
        suspect = null
        return Verdict.Good
    }

    private fun isOld(before: Fix, fix: Fix): Boolean {
        // Two sources often tell the same moment twice. The less exact one is the double.
        val apart = if (fix.accuracy > before.accuracy) DOUBLE_MS else 1
        return fix.at - before.at < apart
    }

    private fun isOnEarth(fix: Fix): Boolean {
        val (lat, lng) = fix.spot
        return lat in -90.0..90.0 && lng in -180.0..180.0 && (lat != 0.0 || lng != 0.0) &&
            fix.accuracy.isFinite() && fix.accuracy > 0
    }

    /** Whether somebody can come from [a] to [b] in the time between them, whatever both are wrong by. */
    private fun isPossible(a: Fix, b: Fix): Boolean {
        val seconds = (b.at - a.at) / 1000.0
        val surely = (a to b) - a.accuracy - b.accuracy
        return surely <= SLACK_M + seconds * fastest(a.trueSpeed, b.trueSpeed, seconds)
    }

    /** Metres per second. */
    private fun fastest(from: Float?, to: Float?, seconds: Double): Double = when {
        // Both were measured: between them somebody can speed up and brake, but not fly.
        from != null && to != null && seconds < 180 -> maxOf(from, to) * 1.5 + 15
        seconds < 600 -> BY_CAR
        else -> BY_TRAIN
    }

    private companion object {
        const val DOUBLE_MS = 1_000L
        const val RECENT_MS = 10 * 60_000L

        /** Satellites confirm a leap within seconds. Wi-Fi and masts have to say the same for much longer. */
        const val EXACT_AGAIN_MS = 2_500L
        const val AGAIN_MS = 10 * 60_000L

        /** Metres. Beyond the first it comes from old Wi-Fi data or masts, beyond the second from one far mast. */
        const val VAGUE_M = 100f
        const val MAST_M = 2_000f
        const val SLACK_M = 30.0

        /** Metres per second: a car on a motorway, and the fastest train. */
        const val BY_CAR = 40.0
        const val BY_TRAIN = 95.0
    }
}
