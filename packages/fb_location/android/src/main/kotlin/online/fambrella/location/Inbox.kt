package online.fambrella.location

import android.content.Context
import android.os.PowerManager
import android.os.SystemClock
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.selects.onTimeout
import kotlinx.coroutines.selects.select

/**
 * Hands events from any thread to the one coroutine that deals with them, one after the other. From [put] until that
 * is done the processor stays awake: Android lets it sleep as soon as a callback has returned, and then the rest
 * would wait for whatever wakes the phone next.
 */
internal class Inbox<T : Any>(
    context: Context,
    name: String,
    private val elapsed: () -> Long = SystemClock::elapsedRealtime,
) {
    private val events = Channel<T>(Channel.UNLIMITED)
    private val waiting = AtomicInteger()

    /** Null only in tests, which know no Android. */
    private val lock = context.getSystemService(PowerManager::class.java)
        ?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fambrella:$name")
        ?.apply { setReferenceCounted(false) }

    /** Something has happened. */
    fun put(event: T) {
        waiting.incrementAndGet()
        stayAwake(EVENT_MS)
        events.trySend(event)
    }

    /**
     * The next event, or null at [until] (milliseconds that go on counting while the phone sleeps). Sleep makes this
     * late; whoever needs an exact time sets an alarm.
     */
    suspend fun next(until: Long?): T? {
        val event = events.tryReceive().getOrNull() ?: wait(until?.let { it - elapsed() })
        if (event != null) waiting.decrementAndGet()
        return event
    }

    /** Keeps the processor awake for something that takes longer, at most [LONGEST_MS]. */
    fun stayAwake(ms: Long) {
        // It ends by itself, so not even a bug can empty the battery.
        lock?.acquire(ms.coerceAtMost(LONGEST_MS))
    }

    /** Nobody listens any more. */
    fun close() {
        if (lock?.isHeld == true) lock.release()
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    private suspend fun wait(ms: Long?): T? {
        if (ms != null && ms <= 0) return null
        close()
        // Something may have come in between, from another thread.
        if (waiting.get() > 0) stayAwake(EVENT_MS)
        if (ms == null) return events.receive()
        return select {
            events.onReceive { it }
            onTimeout(ms) { null }
        }
    }

    companion object {
        private const val EVENT_MS = 2_000L

        /** Far below what Google calls excessive, and enough for one answer of the server. */
        const val LONGEST_MS = 10_000L
    }
}
