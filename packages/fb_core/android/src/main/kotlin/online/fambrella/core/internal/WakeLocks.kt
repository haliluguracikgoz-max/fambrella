package online.fambrella.core.internal

import android.content.Context
import android.os.PowerManager

/**
 * Keeps the processor awake for short work. Every lock ends by itself, so a bug can never drain the battery, and the
 * time is counted: Google shows an app less often when it keeps phones awake for hours.
 */
internal class WakeLocks(context: Context, elapsed: () -> Long) {
    private val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager

    /** How long the phone was kept awake. */
    val time = AwakeTime(elapsed)

    /** A lock that somebody holds. Releasing it twice is harmless. */
    inner class Held internal constructor(private val lock: PowerManager.WakeLock?, maxMs: Long) {
        private var counted: Long? = if (lock == null) null else time.begin(maxMs)

        @Synchronized
        fun release() {
            counted?.let(time::end)
            counted = null
            runCatching { lock?.takeIf { it.isHeld }?.release() }
        }
    }

    /** Takes a lock for at most [maxMs]. */
    fun take(why: String, maxMs: Long = MAX_MS): Held {
        val limit = maxMs.coerceIn(1, MAX_MS)
        val lock = runCatching {
            power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fambrella:$why").apply {
                setReferenceCounted(false)
                acquire(limit)
            }
        }.getOrNull()
        return Held(lock, limit)
    }

    /** Runs [block] with a lock. */
    suspend inline fun <T> awake(why: String, block: suspend () -> T): T {
        val held = take(why)
        try {
            return block()
        } finally {
            held.release()
        }
    }

    companion object {
        /** No single lock lasts longer. What needs more time goes on when the phone wakes up again. */
        const val MAX_MS = 10_000L
    }
}

/** Adds up how long locks were held. Those that overlap count once, and none longer than it was meant to last. */
internal class AwakeTime(private val elapsed: () -> Long) {
    private val deadlines = ArrayList<Long>()
    private var countedUntil = elapsed()
    private var startedAt = countedUntil
    private var heldMs = 0L

    /** A lock begins. The result has to be given back to [end]. */
    @Synchronized
    fun begin(maxMs: Long): Long {
        count()
        return (elapsed() + maxMs).also(deadlines::add)
    }

    @Synchronized
    fun end(deadline: Long) {
        count()
        deadlines.remove(deadline)
    }

    /** How long since when, for example `9 s in 61 min`. */
    @Synchronized
    fun text(): String {
        count()
        return "${(heldMs + 500) / 1000} s in ${sinceMs() / 60_000} min"
    }

    /** How long this has been counting. */
    @Synchronized
    fun sinceMs(): Long = elapsed() - startedAt

    /** Starts at zero again. */
    @Synchronized
    fun restart() {
        count()
        startedAt = countedUntil
        heldMs = 0
    }

    private fun count() {
        val now = elapsed()
        // Nothing has changed since the last time, so the longest one tells how long the phone was kept awake.
        deadlines.maxOrNull()?.let { heldMs += (minOf(now, it) - countedUntil).coerceAtLeast(0) }
        countedUntil = now
    }
}
