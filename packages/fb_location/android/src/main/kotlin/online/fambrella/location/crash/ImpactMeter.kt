package online.fambrella.location.crash

import kotlin.math.abs
import kotlin.math.sign
import kotlin.math.sqrt

/**
 * Measures how hard the phone is hit. It keeps the readings of the last second or so, in memory and nowhere else, and
 * for two minutes one number per second that says how much the phone trembled.
 *
 * Readings that come late or in one batch are judged by the time they were measured at.
 */
internal class ImpactMeter(
    /** The most the sensor can show on one axis, in m/s². */
    range: Float,
) {
    private val limit = range * CLIPPED

    // The last readings, in a ring.
    private val times = LongArray(KEEP)
    private val xs = FloatArray(KEEP)
    private val ys = FloatArray(KEEP)
    private val zs = FloatArray(KEEP)
    private val lengths = FloatArray(KEEP)
    private var next = 0
    private var count = 0

    /** Nanoseconds between two readings, as a rule. */
    private var usualGap = 10e6

    // Pushes that follow each other without a pause: when the first one was, and the last one.
    private var rowSince = 0L
    private var lastFelt = LONG_AGO

    // Weightlessness: since when, and the last time it was long enough to be a fall.
    private var weightlessSince: Long? = null
    private var fellUntil = LONG_AGO

    private val atLimit = List(3) { AtLimit() }
    private val second = Second()
    private val gravity = Gravity()
    private val tremble = FloatArray(REMEMBER)
    private val trembleAt = LongArray(REMEMBER) { -1 }

    /** When the newest reading was measured, in milliseconds. */
    var heardUntil = Long.MIN_VALUE
        private set

    // What the last [Rules.WINDOW_MS] were like. Only valid directly after [add] has returned true.
    var peakG = 0f
        private set
    var hardMs = 0f
        private set
    var changeKmh = 0f
        private set

    /** How long the sensor has been at its limit without a break. */
    var clippedMs = 0f
        private set

    /** The phone was in the air right before: it was dropped or thrown. */
    var fell = false
        private set

    /** When the pushes began that go on without a pause, in milliseconds. */
    val shakingSince get() = rowSince / 1_000_000

    /** They have gone on for longer than any crash takes: somebody shakes the phone or runs with it. */
    val isShaking get() = lastFelt - rowSince >= SHAKING_NS

    /** Takes one reading. Returns true while there is something to look at. */
    fun add(atNs: Long, x: Float, y: Float, z: Float): Boolean {
        val newest = if (count == 0) null else times[(next - 1).mod(KEEP)]
        if (newest != null && atNs <= newest) return false
        val gap = if (newest == null) usualGap else (atNs - newest).toDouble()
        usualGap += (gap.coerceIn(1e6, 60e6) - usualGap) / 64
        // What was lost in a gap is unknown and must not count as if it had been like the reading after it.
        val length = (minOf(gap, usualGap * 1.6) / 1e6).toFloat()
        times[next] = atNs
        xs[next] = x
        ys[next] = y
        zs[next] = z
        lengths[next] = length
        next = (next + 1) % KEEP
        count = minOf(count + 1, KEEP)
        heardUntil = atNs / 1_000_000

        watchTheAir(newest ?: atNs, atNs, x, y, z)
        clippedMs = maxOf(atLimit[0].add(x, length), atLimit[1].add(y, length), atLimit[2].add(z, length))
        if (second.isOver(heardUntil)) endSecond()
        second.add(heardUntil, x, y, z)

        if (!gravity.isKnown) return false
        if (gravity.without(x, y, z) >= Rules.FELT_G * G) {
            if (atNs - lastFelt > PAUSE_NS) rowSince = atNs
            lastFelt = atNs
        }
        if (atNs - lastFelt > WINDOW_NS) return false
        measure(atNs)
        return true
    }

    /** Whether the phone lay still during the second in which [at] lies. Null when that is not known. */
    fun wasQuiet(at: Long): Boolean? {
        val number = at / 1000
        val slot = (number % REMEMBER).toInt()
        return if (trembleAt[slot] == number) tremble[slot] <= QUIET else null
    }

    private fun measure(now: Long) {
        var peak = 0f
        var hard = 0f
        var dx = 0f
        var dy = 0f
        var dz = 0f
        var began = now
        for (back in 1..count) {
            val i = (next - back).mod(KEEP)
            if (now - times[i] >= WINDOW_NS) break
            val push = gravity.without(xs[i], ys[i], zs[i])
            if (push < Rules.FELT_G * G) continue
            began = times[i]
            peak = maxOf(peak, push)
            if (push >= Rules.HARD_G * G) hard += lengths[i]
            dx += (xs[i] - gravity.x) * lengths[i]
            dy += (ys[i] - gravity.y) * lengths[i]
            dz += (zs[i] - gravity.z) * lengths[i]
        }
        peakG = peak / G
        hardMs = hard
        changeKmh = sqrt(dx * dx + dy * dy + dz * dz) / 1000 * 3.6f
        fell = began - fellUntil <= WINDOW_NS
    }

    private fun watchTheAir(beforeNs: Long, atNs: Long, x: Float, y: Float, z: Float) {
        if (x * x + y * y + z * z > WEIGHTLESS * WEIGHTLESS) {
            weightlessSince = null
            return
        }
        // It has been falling since the reading before at most. That matters when some have been lost.
        val since = weightlessSince ?: beforeNs.also { weightlessSince = it }
        if (atNs - since >= FALL_NS) fellUntil = atNs
    }

    private fun endSecond() {
        if (second.isFull) {
            val slot = (second.number % REMEMBER).toInt()
            trembleAt[slot] = second.number
            tremble[slot] = second.tremble()
            gravity.add(second)
        }
        second.clear()
    }

    /** How long one axis has been at the same end of its range. A phone that rattles goes from one end to the other. */
    private inner class AtLimit {
        private var end = 0f
        private var ms = 0f

        fun add(value: Float, length: Float): Float {
            val now = if (abs(value) >= limit) sign(value) else 0f
            ms = if (now == 0f) 0f else if (now == end) ms + length else length
            end = now
            return ms
        }
    }

    /** The readings of the second that is running, added up. */
    private class Second {
        private val sum = DoubleArray(3)
        private var squares = 0.0
        private var size = 0

        /** Seconds since the phone was switched on. */
        var number = -1L
            private set

        /** Enough readings to say something about this second. */
        val isFull get() = size >= FEWEST

        fun isOver(ms: Long) = size > 0 && ms / 1000 != number

        fun add(ms: Long, x: Float, y: Float, z: Float) {
            number = ms / 1000
            size++
            sum[0] += x.toDouble()
            sum[1] += y.toDouble()
            sum[2] += z.toDouble()
            squares += x.toDouble() * x + y.toDouble() * y + z.toDouble() * z
        }

        fun clear() {
            sum.fill(0.0)
            squares = 0.0
            size = 0
        }

        fun mean(axis: Int): Float = (sum[axis] / size).toFloat()

        /** How much the readings differ from each other, in m/s². */
        fun tremble(): Float = sqrt(maxOf(0.0, squares / size - sum.sumOf { (it / size) * (it / size) })).toFloat()

        private companion object {
            const val FEWEST = 20
        }
    }

    /**
     * Which way is down: of the last three seconds, the one in the middle. An impact spoils one second and is not
     * noticed, trembling cancels out within each of them, and when somebody turns the phone this follows at once.
     */
    private class Gravity {
        private val seconds = Array(3) { FloatArray(3) }
        private val numbers = LongArray(3) { -1 }
        private var next = 0
        var x = 0f
            private set
        var y = 0f
            private set
        var z = 0f
            private set

        /** Not in the first seconds, and not after a gap. */
        var isKnown = false
            private set

        fun add(second: Second) {
            for (axis in 0..2) seconds[next][axis] = second.mean(axis)
            numbers[next] = second.number
            next = (next + 1) % 3
            isKnown = numbers.all { it >= 0 && second.number - it < FRESH_SEC }
            x = middle(0)
            y = middle(1)
            z = middle(2)
        }

        private fun middle(axis: Int): Float {
            val (a, b, c) = seconds
            return maxOf(minOf(a[axis], b[axis]), minOf(maxOf(a[axis], b[axis]), c[axis]))
        }

        /** How hard the phone is pushed apart from gravity, in m/s². */
        fun without(ax: Float, ay: Float, az: Float): Float =
            sqrt((ax - x) * (ax - x) + (ay - y) * (ay - y) + (az - z) * (az - z))

        private companion object {
            const val FRESH_SEC = 10
        }
    }

    companion object {
        const val G = 9.80665f
        private const val WINDOW_NS = Rules.WINDOW_MS * 1_000_000L
        private const val LONG_AGO = Long.MIN_VALUE / 2

        /** From here on the sensor is at its limit. */
        private const val CLIPPED = 0.95f

        /** Readings to keep: more than a second at 100 per second, and the whole window on the fastest sensors. */
        private const val KEEP = 128

        /**
         * A falling phone reads nothing, or a little when it spins; in a car that drives it reads 1 g and more.
         * Whatever hits the ground fast enough to pass for a crash (8 km/h, of which a third is the jump back) has been
         * falling for more than 150 ms.
         */
        private const val WEIGHTLESS = 0.75f * G
        private const val FALL_NS = 130_000_000L

        /** Whoever shakes a phone changes the direction three times a second at least. */
        private const val PAUSE_NS = 250_000_000L

        /** The impact itself takes 150 ms, and a phone in a pocket goes on swinging for up to a second. */
        private const val SHAKING_NS = 1_500_000_000L

        /** Seconds for which [wasQuiet] has an answer. */
        private const val REMEMBER = 128

        /**
         * Assumed and not measured: a running engine makes a phone tremble by up to 0.2 m/s², a smooth road at 50 km/h
         * by 0.5.
         */
        private const val QUIET = 0.3f
    }
}
