package online.fambrella.wear

import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.Delivery
import online.fambrella.core.FbCoreApi
import online.fambrella.core.OutboundQueue
import online.fambrella.core.parseJsonObject
import online.fambrella.core.time
import online.fambrella.core.toIso

/**
 * "I'm OK" from the watch, once for each time somebody has pressed it. The family reads when that was, not when it
 * came here. A message that comes twice is one press, also after a restart, and one that comes after a newer one says
 * nothing new.
 */
internal class WatchOk(private val core: FbCoreApi, private val clock: WatchClock) {
    /** [touchedAt] by the clock of the watch, [at] by that of the server. The server knows a press by [at]. */
    private class Press(val touchedAt: Instant, val at: Instant, val ticket: OutboundQueue.Ticket? = null)

    private val turn = Mutex()
    private var last: Press? = null

    /** Waits up to [wait] for the answer of the server. */
    suspend fun say(touchedAt: Instant, wait: Duration): Delivery {
        val ticket = turn.withLock {
            val now = core.now()
            // Never one that lies ahead: it would make every later press look old.
            val at = minOf(clock.fromWatch(touchedAt), now)
            if (at < now.minus(LIFE)) return Delivery.Expired
            val known = (last ?: read())?.takeIf { it.touchedAt == touchedAt || at <= it.at }
            known?.ticket ?: send(known ?: Press(touchedAt, at), isLate = at < now.minus(LATE))
        }
        return ticket.await(wait)
    }

    suspend fun forget() = turn.withLock {
        last = null
        core.storage.delete(FILE)
    }

    private suspend fun send(press: Press, isLate: Boolean): OutboundQueue.Ticket {
        val body = buildJsonObject { put("at", press.at.toIso()) }
        // The same key as the button on the phone. What was pressed there meanwhile must not make room for a late one.
        val ticket = core.queue.enqueue("/device/ok", body, key = "ok", expiresAt = press.at.plus(LIFE), urgent = true, replace = !isLate)
        last = Press(press.touchedAt, press.at, ticket)
        core.storage.keep(FILE, buildJsonObject {
            put("touchedAt", press.touchedAt.toIso())
            put("at", press.at.toIso())
        })
        return ticket
    }

    private suspend fun read(): Press? = core.storage.read(FILE)?.decodeToString()?.let(::parseJsonObject)?.run {
        Press(time("touchedAt") ?: return null, time("at") ?: return null)
    }

    private companion object {
        const val FILE = "wear-ok"

        /** After that it is no news any more. */
        val LIFE: Duration = Duration.ofHours(24)
        val LATE: Duration = Duration.ofMinutes(1)
    }
}
