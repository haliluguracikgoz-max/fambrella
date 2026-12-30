package online.fambrella.location

/**
 * When waiting positions go to the server.
 *
 * Every call keeps the radio awake for some seconds, so they travel together: with the next word from the server or
 * after two minutes, unless somebody waits for them. Without an answer it tries again more and more rarely. All times
 * are milliseconds that go on counting while the phone sleeps. Not thread-safe; one owner calls it.
 */
internal class Dispatch {
    private var waitsSince: Long? = null
    private var isUrgent = false
    private var failures = 0
    private var failedAt = 0L
    private var talkedAt = 0L

    /** False while the last try has found nobody. */
    val isAnswered: Boolean get() = failures == 0

    /** A position waits. With [urgent] somebody waits for it. */
    fun onKept(now: Long, urgent: Boolean) {
        if (waitsSince == null) waitsSince = now
        isUrgent = isUrgent || urgent
    }

    /** Whatever waits should not wait any longer. */
    fun onHurry() {
        isUrgent = isUrgent || waitsSince != null
    }

    /** The radio is awake, or there is a network again: a good moment for whatever waits, also after failures. */
    fun onChance() {
        failures = 0
        onHurry()
    }

    /** The server has answered. [left] says whether more positions wait. */
    fun onSent(now: Long, left: Boolean) {
        failures = 0
        talkedAt = now
        waitsSince = now.takeIf { left }
        isUrgent = left
    }

    /** Nothing waits any more, because it was thrown away. */
    fun onForgotten() {
        waitsSince = null
        isUrgent = false
        failures = 0
    }

    /** Nobody has answered. */
    fun onFailed(now: Long) {
        failures++
        failedAt = now
    }

    /**
     * When to send, or null when there is no reason to. While somebody [watches][isWatched] the phone says something
     * at least twice a minute, also without a position: only from the answer it learns that they still watch.
     */
    fun dueAt(isWatched: Boolean): Long? {
        val since = waitsSince
        val forPositions = if (since == null || isUrgent) since else since + PATIENCE_MS
        val forWatchers = if (isWatched) talkedAt + WORD_MS else null
        val due = listOfNotNull(forPositions, forWatchers).minOrNull() ?: return null
        if (failures == 0) return due
        val pause = PAUSES_MS[minOf(failures, PAUSES_MS.size) - 1]
        return maxOf(due, failedAt + if (isWatched) minOf(pause, WATCHED_PAUSE_MS) else pause)
    }

    private companion object {
        const val PATIENCE_MS = 120_000L
        const val WORD_MS = 28_000L
        const val WATCHED_PAUSE_MS = 10_000L
        val PAUSES_MS = longArrayOf(5_000, 15_000, 30_000, 60_000, 120_000, 300_000)
    }
}
