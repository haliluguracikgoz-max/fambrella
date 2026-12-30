package online.fambrella.wear

import android.content.Context
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.core.Discretion
import online.fambrella.core.FbCoreApi
import online.fambrella.core.isSignedIn
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.WatchLink

/** Keeps the data item `/summary` true: the family at a glance, as the watch shows it. */
internal class SummaryPost(
    private val context: Context,
    private val core: FbCoreApi,
    private val watches: Watches,
    private val clock: WatchClock,
    private val health: Boolean,
) {
    private val discretion = Discretion.of(core)
    private val turn = Mutex()
    private var written: Summary? = null

    /** How far the phone was ahead then. */
    private var writtenAhead = Duration.ZERO

    /** When the configuration was last fetched for a watch. The core only counts what comes over the link. */
    @Volatile private var fetchedAt: Instant? = null

    /**
     * Writes it when something in it has changed. When only its age has, that waits for [RENEW], so that the watch does
     * not call it old while all is quiet. With [anyway] it is written in any case. False when it could not be.
     */
    suspend fun write(anyway: Boolean = false): Boolean = turn.withLock {
        val facts = facts() ?: return false
        val next = facts.forTheWatch(health)
        val ahead = clock.ahead()
        val last = written.takeIf { ahead == writtenAhead }
        val same = last != null && last == next.copy(updatedAt = last.updatedAt)
        if (same && !anyway && Duration.between(Instant.parse(last.updatedAt), facts.heardAt) < RENEW) return true
        if (!watches.put(WatchLink.SUMMARY, clock.toWatch(WatchLink.encode(next), ahead))) return false
        written = next
        writtenAhead = ahead
        return true
    }

    /** Asks the server first. False when it does not answer; then the watch gets what there is, with its true age. */
    suspend fun refresh(): Boolean {
        val fresh = withTimeoutOrNull(FETCH_MS) { core.fetchConfig() } != null
        if (fresh) fetchedAt = core.now()
        return write(anyway = true) && fresh
    }

    suspend fun emergencyNumber(): String = withTimeoutOrNull(NUMBER_MS) { core.ports.alert?.emergencyNumber() } ?: EMERGENCY

    /** Null right after signing in, until the family is there. */
    private suspend fun facts(): Facts? {
        core.awaitReady()
        val signedIn = core.isSignedIn
        val config = core.config.value
        if (signedIn && config == null) return null
        val sight = discretion.look()
        val off = signedIn && config?.off == true
        val family = sight.summary?.takeIf { signedIn && !off }
        // What was fetched during an own silent SOS would make the family look younger than it did a second before.
        val asked = fetchedAt?.takeIf { sight.since == null || it < sight.since }
        val alert = core.ports.alert
        return Facts(
            lang = core.localized(context).resources.configuration.locales[0].language,
            emergencyNumber = emergencyNumber(),
            off = off,
            canCall = !signedIn || sight.canCall,
            family = family,
            // That nobody is signed in, or everything is off, does not grow old.
            heardAt = family?.let { listOfNotNull(it.updatedAt, sight.heardAt, asked).maxOrNull() } ?: core.now(),
            paused = sight.paused,
            own = alert?.sos?.value,
        )
    }

    private companion object {
        /** The watch calls data old after 15 minutes. */
        val RENEW: Duration = Duration.ofMinutes(10)

        /** The watch waits 8 seconds for the answer. */
        const val FETCH_MS = 5_000L
        const val NUMBER_MS = 1_000L

        /** Rings in every country with a GSM network. */
        const val EMERGENCY = "112"
    }
}
