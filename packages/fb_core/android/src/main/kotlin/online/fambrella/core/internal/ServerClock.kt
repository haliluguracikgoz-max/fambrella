package online.fambrella.core.internal

import java.time.Instant
import kotlin.math.abs

/**
 * The server's time on this phone. A phone with a wrong clock must neither think that an emergency has expired nor
 * remind of a medicine at the wrong hour.
 *
 * While the phone is on, time is counted from the last answer of the server with a clock that nobody can set. After
 * a restart the phone's own clock counts again, corrected by the difference that was known, unless Android sets the
 * time itself.
 */
internal class ServerClock(
    private val wall: () -> Long,
    private val elapsed: () -> Long,
    private val bootId: () -> Int,
    private val automatic: () -> Boolean,
) {
    /** One comparison of the clocks. */
    data class Sync(val serverMs: Long, val wallMs: Long, val elapsedMs: Long, val bootId: Int)

    @Volatile
    private var sync: Sync? = null

    /** The last comparison, to be stored. */
    val known: Sync? get() = sync

    /** Uses a stored comparison, unless there is already a newer one. */
    fun restore(saved: Sync?) {
        if (sync == null) sync = saved
    }

    /** Takes over the server's time and returns by how many milliseconds [now] has moved. */
    @Synchronized
    fun set(server: Instant): Long {
        val moved = server.toEpochMilli() - now()
        // The way through the network takes a different time every day. Following that would only make time jump.
        if (abs(moved) < JITTER_MS && sync?.bootId == bootId()) return 0
        sync = Sync(server.toEpochMilli(), wall(), elapsed(), bootId())
        return moved
    }

    /**
     * Somebody may have set the phone's own clock. [now] does not follow that while the phone is on, but after a
     * restart it is worked out from the difference between the two, so that has to be the new one. Returns whether
     * there is something to be stored again.
     */
    @Synchronized
    fun measure(): Boolean {
        val s = sync?.takeIf { it.bootId == bootId() } ?: return false
        if (abs((wall() - s.wallMs) - (elapsed() - s.elapsedMs)) < JITTER_MS) return false
        sync = Sync(now(), wall(), elapsed(), bootId())
        return true
    }

    /** Milliseconds since 1970 on the server's clock. */
    fun now(): Long {
        val s = sync ?: return wall()
        if (s.bootId == bootId() && elapsed() >= s.elapsedMs) return s.serverMs + (elapsed() - s.elapsedMs)
        val difference = s.serverMs - s.wallMs
        return if (automatic() || abs(difference) < SMALL_MS) wall() else wall() + difference
    }

    /** By how many milliseconds the server's clock is ahead of the one on the phone, negative when it is behind. */
    fun ahead(): Long = now() - wall()

    /** The moment on the clock that counts since the phone was switched on, for alarms. */
    fun toElapsed(server: Instant): Long = elapsed() + (server.toEpochMilli() - now())

    private companion object {
        const val SMALL_MS = 120_000L
        const val JITTER_MS = 2_000L
    }
}
