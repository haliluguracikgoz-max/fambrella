package online.fambrella.location.crash

import online.fambrella.location.Fix

/**
 * Decides whether a car has crashed, from the accelerometer and the speed the satellites measure.
 *
 * Three things have to follow each other, because each alone happens every day: a hard impact at driving speed, then
 * the loss of that speed, then standing still. How much of each is written in [Rules].
 *
 * It knows no Android, no clock and no threads. Every event brings the time it was measured at, in the same count
 * (milliseconds or nanoseconds that go on while the phone sleeps), and the answer is what has to be done now. Readings
 * and positions may arrive in batches and out of step with each other by a few seconds: they are judged by when they
 * were measured. Not thread-safe; one owner calls it.
 */
internal class CrashDetector(
    sensitivity: Sensitivity,
    /** The most the sensor can show on one axis, in m/s². See [canJudge]. */
    range: Float,
) {
    /** What has to be done. */
    sealed interface Do {
        /**
         * Something hit the phone hard. Keep the processor awake until everything measured before [until] has arrived,
         * or what follows is missed.
         */
        data class StayAwake(val until: Long) : Do

        /** It was a crash. The phone may sleep again as far as this is concerned. */
        data object Crash : Do

        /** It was none, or nobody can tell. The phone may sleep again. */
        data class Dismiss(val why: Why) : Do
    }

    /** Why an impact was no crash. [code] is for the diary. */
    enum class Why(val code: String) {
        /** Too slow before, for example a phone that falls while its owner gets out. */
        TooSlow("too slow"),

        /** Nobody knows how fast it was. */
        NoSpeed("no speed"),

        /** The pushes did not end, as after an impact: somebody shakes the phone. */
        Shaken("shaken"),

        /** It drove on, for example after the phone was knocked over. */
        DrivesOn("drives on"),

        /** It stopped but did not come to rest in time. */
        NotStill("not still"),

        /** No satellites, and the phone trembled all the time: it can be anything. */
        Unclear("unclear"),
    }

    /** An impact that is being judged. Several of one accident count as one, and the last of them is [at]. */
    private class Suspicion(val at: Long, val since: Long, val rules: Rules, var wasFast: Boolean) {
        /** Up to when everything has been looked at. */
        var judged = at
        var hasStopped = false
        var stillSec = 0
    }

    private val own = sensitivity.rules
    private val meter = ImpactMeter(range)
    private val drive = DriveLog()
    private var suspicion: Suspicion? = null
    private var silentUntil = Long.MIN_VALUE
    private var carefulUntil = Long.MIN_VALUE

    /** A position came in. While somebody drives there should be one every second. */
    fun onFix(fix: Fix): List<Do> {
        drive.add(fix)
        return judge()
    }

    /** A reading of the accelerometer came in, in m/s² with gravity, as Android delivers it. */
    fun onSample(atNs: Long, x: Float, y: Float, z: Float): List<Do> {
        val before = meter.heardUntil
        val isHit = meter.add(atNs, x, y, z)
        val hit = if (isHit) suspect(meter.heardUntil) else NOTHING
        if (hit.isNotEmpty() || suspicion == null || meter.heardUntil / 1000 == before / 1000) return hit
        return judge()
    }

    /** Looks at an impact, which can be a new one or more of the one before. */
    private fun suspect(now: Long): List<Do> {
        if (!drive.isUnderway || now < silentUntil) return NOTHING
        val open = suspicion
        if (meter.isShaking) {
            return if (open != null && open.since >= meter.shakingSince) dismiss(open, Why.Shaken) else NOTHING
        }
        // A car can hit the barrier first and a tree after that. What comes when it stands is somebody at the phone.
        if (open != null && (open.hasStopped || now - open.since > ONE_ACCIDENT_MS)) return NOTHING
        // It fell, or the last impact was none: now it has to be one that is hard to mistake.
        val rules = open?.rules ?: if (meter.fell || now < carefulUntil) Sensitivity.Low.rules else own
        if (!passes(rules)) return NOTHING
        suspicion = Suspicion(now, open?.since ?: now, rules, open?.wasFast ?: false)
        if (open != null && now - open.at < 1000) return NOTHING
        return listOf(Do.StayAwake(now + DECIDED_MS + LATE_MS + 1000))
    }

    private fun passes(rules: Rules): Boolean = meter.clippedMs >= rules.clippedMs ||
        meter.peakG >= rules.peakG && meter.hardMs >= rules.hardMs && meter.changeKmh >= rules.changeKmh

    /** Goes through the time since the impact, second by second, as far as it is known. */
    private fun judge(): List<Do> {
        val open = suspicion ?: return NOTHING
        val now = maxOf(meter.heardUntil, drive.heardUntil)
        if (!open.wasFast) {
            // The position from just before the impact may still be on its way.
            if (drive.heardUntil < open.at && now < open.at + LATE_MS) return NOTHING
            val speed = drive.speedBefore(open.at) ?: return dismiss(open, Why.NoSpeed)
            if (speed < open.rules.speedKmh) return dismiss(open, Why.TooSlow)
            open.wasFast = true
        }
        while (true) {
            val second = open.judged + 1000
            val isComplete = minOf(drive.heardUntil, meter.heardUntil - 1000) >= second
            if (!isComplete && now < second + LATE_MS) return NOTHING
            open.judged = second
            val verdict = lookAt(open, second)
            if (verdict.isNotEmpty()) return verdict
        }
    }

    private fun lookAt(open: Suspicion, second: Long): List<Do> {
        val isLate = second - open.at >= open.rules.stopSec * 1000L
        val speed = drive.speedAt(second)
        if (speed != null) {
            if (speed <= Rules.STOP_KMH) open.hasStopped = true
            if (speed <= Rules.STILL_KMH) open.stillSec++
            if (speed > Rules.MOVES_KMH) open.stillSec = 0
            if (isLate && (!open.hasStopped || speed > OFF_AGAIN_KMH)) return dismiss(open, Why.DrivesOn)
        } else if (meter.wasQuiet(second) == true) {
            // Without satellites the phone itself tells: it trembles while the car drives and lies still after that.
            open.hasStopped = true
            open.stillSec++
        } else if (isLate && drive.travelled(open.at + SETTLE_MS, second)) {
            return dismiss(open, Why.DrivesOn)
        }
        if (open.stillSec >= open.rules.stillSec) {
            suspicion = null
            silentUntil = open.at + AFTER_CRASH_MS
            return listOf(Do.Crash)
        }
        if (second < open.at + DECIDED_MS) return NOTHING
        return dismiss(open, if (open.hasStopped) Why.NotStill else Why.Unclear)
    }

    private fun dismiss(open: Suspicion, why: Why): List<Do> {
        suspicion = null
        carefulUntil = open.at + CAREFUL_MS
        return listOf(Do.Dismiss(why))
    }

    companion object {
        private val NOTHING = emptyList<Do>()

        /**
         * Whether a sensor with this [range] can tell a crash from a quick hand. One that ends at 2 g cannot: gravity
         * takes half of that, and whoever grabs the phone pushes it to the limit. Android demands 4 g.
         */
        fun canJudge(range: Float): Boolean = range >= 3.5f * ImpactMeter.G

        /** A minute after the impact it is decided, whatever is missing. */
        private const val DECIDED_MS = 60_000L

        /** Readings and positions may be out of step by this much. */
        private const val LATE_MS = 5_000L

        /** The satellites notice with a delay that the car has come to a stop. */
        private const val SETTLE_MS = 3_000L

        /** Several impacts within this time are one accident. */
        private const val ONE_ACCIDENT_MS = 15_000L

        /** After an impact that was no crash only a harder one counts for a while: a phone seldom falls only once. */
        private const val CAREFUL_MS = 60_000L

        /** After a crash somebody is already being asked, and has perhaps just said that nothing happened. */
        private const val AFTER_CRASH_MS = 10 * 60_000L

        /** Faster than anything the satellites make up while a car stands. */
        private const val OFF_AGAIN_KMH = 20f
    }
}
