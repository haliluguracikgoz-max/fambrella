package online.fambrella.location

import kotlin.math.pow
import kotlin.math.sqrt

/**
 * Tells from the jolts of a few seconds whether somebody walks with the phone.
 *
 * A phone that moves says little about its owner: it may lie forgotten in a car, or be pushed about by a robot that
 * cleans the floor. Steps are different. They come once or twice a second, one like the other, while whatever a road
 * does to a phone hardly follows a beat, and pushes it up as hard as down. So the readings are compared with themselves
 * one step and two steps later, and the heel has to be harder than what follows. Whoever walks is seen the next time if
 * not this time, so a doubt counts as no.
 *
 * It cannot tell who walks. Whoever takes the phone of somebody else along looks like its owner.
 *
 * It knows no Android. The readings come one after the other, in m/s², each with its own time.
 */
internal class Gait {
    private val beats = DoubleArray(WINDOW)
    private var count = 0
    private var slotAt = 0L
    private var sum = 0.0
    private var inSlot = 0

    /** Takes a reading. True as soon as the last seconds were steps. */
    fun onSample(ns: Long, x: Float, y: Float, z: Float): Boolean {
        if (count == 0 && inSlot == 0) slotAt = ns
        // Whoever has missed some seconds cannot compare them.
        if (ns - slotAt > SLOT_NS * GAP || ns < slotAt) restart(ns)
        var walks = false
        if (ns - slotAt >= SLOT_NS && inSlot > 0) {
            // The mean of the readings in between takes away the trembling of an engine.
            val mean = sum / inSlot
            while (ns - slotAt >= SLOT_NS) {
                beats[count++ % WINDOW] = mean
                slotAt += SLOT_NS
                if (count >= WINDOW && count % EVERY == 0) walks = walks || areSteps()
            }
            sum = 0.0
            inSlot = 0
        }
        sum += sqrt((x * x + y * y + z * z).toDouble())
        inSlot++
        return walks
    }

    private fun restart(ns: Long) {
        count = 0
        slotAt = ns
        sum = 0.0
        inSlot = 0
    }

    private fun areSteps(): Boolean {
        val mean = beats.average()
        val now = DoubleArray(WINDOW) { beats[(count + it) % WINDOW] - mean }
        val strength = sqrt(now.sumOf { it * it } / WINDOW)
        if (strength < WEAKEST) return false
        val heel = now.sumOf { (it / strength).pow(3) } / WINDOW
        val step = (SHORTEST..LONGEST).maxBy { now.likeness(it) }
        val once = now.likeness(step)
        // The left foot and the right one differ, but after two steps it is the same foot again.
        val twice = (2 * step - 2..2 * step + 2).maxOf { now.likeness(it) }
        return once + twice + heel.coerceIn(0.0, 1.0) / 2 >= SURE
    }

    /** How much the readings look like the ones [later], from -1 to 1. */
    private fun DoubleArray.likeness(later: Int): Double {
        var both = 0.0
        var first = 0.0
        var second = 0.0
        for (i in 0 until size - later) {
            both += this[i] * this[i + later]
            first += this[i] * this[i]
            second += this[i + later] * this[i + later]
        }
        return if (first == 0.0 || second == 0.0) 0.0 else both / sqrt(first * second)
    }

    companion object {
        /** How long it takes at most to recognise a walk. Nobody has to hear more. */
        const val LISTENS_MS = 9_000L

        private const val SLOT_NS = 40_000_000L
        private const val GAP = 5

        /** Four seconds, looked at twice a second. */
        private const val WINDOW = 100
        private const val EVERY = 12

        /** A step takes 0.36 to 0.92 seconds. */
        private const val SHORTEST = 9
        private const val LONGEST = 23

        /** m/s². The slow steps of an old person give about twice as much. */
        private const val WEAKEST = 0.4

        /** Of 2.5. See the test for what this lets through and what not. */
        private const val SURE = 2.0
    }
}
