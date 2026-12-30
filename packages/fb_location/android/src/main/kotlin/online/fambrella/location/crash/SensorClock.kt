package online.fambrella.location.crash

/**
 * Brings the times of the readings into the count of the positions: nanoseconds since the phone was switched on, sleep
 * included. Android asks the makers of phones to use that count for sensors, too, but does not demand it, and some
 * phones leave out the sleep or count from another day. Then an impact would be compared with the speed of another
 * moment.
 */
internal class SensorClock {
    private var shift = 0L

    /** The time of a reading that says [readingNs] and arrives at [nowNs]. */
    fun inOurs(readingNs: Long, nowNs: Long): Long {
        val age = nowNs - readingNs - shift
        // Nothing comes from the future, and nothing waits this long. The newest of a batch puts it right.
        val oldest = if (shift == 0L) LONGEST_WAIT_NS else SHIFTED_WAIT_NS
        if (age !in -ERROR_NS..oldest) shift = nowNs - readingNs
        return readingNs + shift
    }

    private companion object {
        /** How far the two clocks may be apart in a phone that does it right. */
        const val ERROR_NS = 100_000_000L

        /** The largest sensor memories hold a hundred seconds of readings while the processor sleeps. */
        const val LONGEST_WAIT_NS = 120_000_000_000L

        /** A clock that stops while the phone sleeps falls behind again and again, so this one is watched closely. */
        const val SHIFTED_WAIT_NS = 5_000_000_000L
    }
}
