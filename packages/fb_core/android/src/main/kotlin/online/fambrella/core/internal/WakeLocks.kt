package online.fambrella.core.internal

import android.content.Context
import android.os.PowerManager

/**
 * Keeps the processor awake for short work. Every lock ends by itself, so a bug can never drain the battery, and the
 * time is counted: Google shows an app less often when it keeps phones awake for hours.
 *
 * All share one lock of Android's. Each call to Android has to wait until it has time, and while it is busy with sixty
 * notifications that is long: with a lock for each envelope an SOS behind them came seconds too late. So Android is
 * asked only when the first one comes, when the last one goes, and when somebody needs it longer than the others.
 */
internal class WakeLocks(private val elapsed: () -> Long, private val phone: Phone) {
    constructor(context: Context, elapsed: () -> Long) : this(elapsed, AndroidLock(context))

    /** The lock of Android. */
    interface Phone {
        /** Stays awake for this long from now on, whatever was said before. */
        fun hold(ms: Long)

        /** May sleep again. */
        fun letGo()
    }

    /** How long the phone was kept awake. */
    val time = AwakeTime(elapsed)

    /** Until when Android keeps the phone awake for us. */
    private var until = 0L

    /** A lock that somebody holds. Releasing it twice is harmless. */
    inner class Held internal constructor(private var deadline: Long?) {
        fun release() {
            synchronized(this@WakeLocks) {
                time.end(deadline ?: return)
                deadline = null
                if (time.isAwake || until == 0L) return
                until = 0
                runCatching { phone.letGo() }
            }
        }
    }

    /** Takes a lock for at most [maxMs]. */
    @Synchronized
    fun take(maxMs: Long = MAX_MS): Held {
        val limit = maxMs.coerceIn(1, MAX_MS)
        if (elapsed() + limit > until) {
            // A little longer than needed, otherwise the next one a millisecond later would have to ask again.
            until = if (runCatching { phone.hold(limit + SPARE_MS) }.isSuccess) elapsed() + limit + SPARE_MS else 0
        }
        return Held(time.begin(limit))
    }

    /** Runs [block] with a lock. */
    suspend inline fun <T> awake(block: suspend () -> T): T {
        val held = take()
        try {
            return block()
        } finally {
            held.release()
        }
    }

    companion object {
        /** No single lock lasts longer. What needs more time goes on when the phone wakes up again. */
        const val MAX_MS = 10_000L
        private const val SPARE_MS = 2_000L
    }
}

private class AndroidLock(context: Context) : WakeLocks.Phone {
    private val lock = (context.getSystemService(Context.POWER_SERVICE) as PowerManager)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fambrella:core").apply { setReferenceCounted(false) }

    override fun hold(ms: Long) = lock.acquire(ms)

    override fun letGo() = lock.release()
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

    /** Whether somebody still needs the phone awake. */
    val isAwake: Boolean
        @Synchronized get() = elapsed().let { now -> deadlines.any { it > now } }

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
