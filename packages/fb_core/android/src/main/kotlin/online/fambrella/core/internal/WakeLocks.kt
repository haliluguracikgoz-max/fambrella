package online.fambrella.core.internal

import android.content.Context
import android.os.PowerManager

/**
 * Keeps the processor awake for short work. Every lock ends by itself, so a bug can never drain the battery, and the
 * time is counted: Google shows an app less often when it keeps phones awake for hours.
 *
 * All share one lock of Android's. While Android is busy with sixty notifications every call to it waits, a tenth of a
 * second and sometimes two whole ones, and with a lock for each envelope an SOS behind them came seconds too late. So
 * only the first one waits for Android. Holding on for longer and letting go happen on the side, in [later].
 */
internal class WakeLocks(private val elapsed: () -> Long, private val phone: Phone, private val later: (work: () -> Unit) -> Unit) {
    constructor(context: Context, elapsed: () -> Long, later: (work: () -> Unit) -> Unit) : this(elapsed, AndroidLock(context), later)

    /** The lock of Android. */
    interface Phone {
        /** Stays awake for this long from now on, whatever was said before. */
        fun hold(ms: Long)

        /** May sleep again. */
        fun letGo()
    }

    /** How long the phone was kept awake. */
    val time = AwakeTime(elapsed)

    /** Until when Android keeps the phone awake for us. It changes only once Android has answered. */
    private var until = 0L
    private var isPlanned = false

    /** A lock that somebody holds. Releasing it twice is harmless. */
    inner class Held internal constructor(private var deadline: Long?) {
        fun release() {
            synchronized(this@WakeLocks) {
                time.end(deadline ?: return)
                deadline = null
                if (time.last == null && until != 0L) plan()
            }
        }
    }

    /** Takes a lock for at most [maxMs]. When this returns, the phone stays awake. */
    fun take(maxMs: Long = MAX_MS): Held {
        val limit = maxMs.coerceIn(1, MAX_MS)
        val held: Held
        synchronized(this) {
            held = Held(time.begin(limit))
            val sure = until - elapsed()
            if (sure >= limit) return held
            if (sure >= SURE_MS) {
                plan()
                return held
            }
        }
        settle()
        return held
    }

    private fun plan() {
        if (isPlanned) return
        isPlanned = true
        later(::settle)
    }

    /** Tells Android what is needed now. One call after the other, and nobody else waits for it here. */
    private fun settle() {
        synchronized(phone) {
            val last = synchronized(this) {
                isPlanned = false
                val last = time.last
                if (last == null && until == 0L || last != null && last <= until) return
                // From here on whoever comes knows that the phone may fall asleep, and asks again.
                if (last == null) until = 0
                last
            }
            if (last == null) {
                runCatching { phone.letGo() }
                return
            }
            // A little longer than needed, otherwise the next one a millisecond later would have to ask again.
            val wanted = last + SPARE_MS
            val works = runCatching { phone.hold(wanted - elapsed()) }.isSuccess
            synchronized(this) { until = if (works) wanted else 0 }
        }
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

        /** So long the lock has to last at least, for Android to have time to hold on to it. */
        private const val SURE_MS = 4_000L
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

    /** When the last lock that is still held ends, or null. */
    val last: Long?
        @Synchronized get() = deadlines.maxOrNull()?.takeIf { it > elapsed() }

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
