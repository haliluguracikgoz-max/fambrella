package online.fambrella.core.internal.link

import online.fambrella.core.LinkReason
import online.fambrella.core.NetworkKind

/**
 * Decides when to connect, when a connection is dead and when to try again.
 *
 * It knows no Android, no clock and no threads: every event brings the time with it (milliseconds that go on
 * counting while the phone sleeps), and the answer is what has to be done now. After every event the owner asks
 * [wake] when it wants to be called with [onTime] again. Not thread-safe; one owner calls it.
 */
internal class LinkMachine(private val tuner: KeepaliveTuner, private val chance: () -> Double = Math::random) {
    /** The network in use. [id] differs for every network, also for two Wi-Fis. */
    data class Net(val id: Long, val kind: NetworkKind)

    /** What has to be done. */
    sealed interface Do {
        /** Open connection number [id]. */
        data class Open(val id: Int) : Do

        /** Close connection number [id]. */
        data class Close(val id: Int, val why: String) : Do

        /** Ask the server something over connection [id] and report the answer, or [onSilent] without one. */
        data class Probe(val id: Int) : Do

        /** Tell the server about the network and the wanted interval. */
        data class Tell(val id: Int, val kind: NetworkKind, val keepaliveSec: Int) : Do

        /** The server does not accept this device: find out whether that is final. */
        data object CheckSession : Do

        /** A line for the diary. */
        data class Note(val event: String, val detail: String = "") : Do
    }

    /** When to call [onTime] again. [asleep] is true when it is worth waking the phone for it. */
    data class Wake(val at: Long, val asleep: Boolean)

    private class Line(val id: Int, val net: Net, val askedSec: Int, val startedAt: Long) {
        var since = 0L
        var heardAt = 0L
        var keepaliveSec = askedSec
        var tunable = true
        var probing = false

        fun deadline() = heardAt + keepaliveSec * 1000L + GRACE_MS
    }

    private var wanted = false
    private var awake = true
    private var net: Net? = null
    private var up: Line? = null
    private var trying: Line? = null
    private var attempt = 0

    /** Connections in a row over this network that stood for less than a minute. */
    private var brief = 0
    private var replacedCount = 0
    private var refusedCount = 0
    private var retryAt: Long? = null
    private var lastTryAt = Long.MIN_VALUE / 2
    private var nextId = 1

    /** Why there is no connection; null while there is one. */
    var reason: LinkReason? = LinkReason.SignedOut
        private set

    /** The number of the connection that stands, or null. */
    val upId: Int? get() = up?.id

    /** The interval the present connection uses, or null. */
    val keepaliveSec: Int? get() = up?.keepaliveSec

    /** Since when a connection is being made, or null. */
    val tryingSince: Long? get() = trying?.startedAt

    /** What to say in the first frame of connection [id]. */
    fun asked(id: Int): Pair<NetworkKind, Int>? = trying?.takeIf { it.id == id }?.let { it.net.kind to it.askedSec }

    // ------------------------------------------------------------------ events

    /** Somebody signed in, or out. [why] is the reason when there should be no connection. */
    fun onWanted(on: Boolean, now: Long, why: LinkReason = LinkReason.SignedOut): List<Do> = act {
        if (!on) reason = why
        if (on == wanted) return@act
        wanted = on
        attempt = 0
        replacedCount = 0
        refusedCount = 0
        if (on) {
            reason = if (net == null) LinkReason.NoNetwork else LinkReason.Starting
            if (net != null) open(now)
        } else {
            hangUp("not wanted")
            retryAt = null
        }
    }

    /** The network in use changed; null means there is none. */
    fun onNetwork(now: Long, network: Net?): List<Do> = act {
        val before = net
        net = network
        if (!wanted || network == before) return@act
        if (network == null) {
            val stood = up != null
            hangUp("no network")
            retryAt = null
            attempt = 0
            if (reason != LinkReason.Refused) reason = LinkReason.NoNetwork
            if (stood) add(Do.Note("dropped", "no network"))
            return@act
        }
        val line = up
        if (line != null && line.net.id == network.id) {
            // The connection already runs over this network: it came back in time, or only its kind has changed.
            trying?.let { close(it, "not needed") }
            trying = null
            retryAt = null
            if (network.kind != line.net.kind) add(Do.Tell(line.id, network.kind, line.keepaliveSec))
            return@act
        }
        if (network.id == before?.id) return@act
        add(Do.Note("network", network.kind.id))
        // The old connection stays until the new one stands, so that there is no gap.
        attempt = 0
        brief = 0
        trying?.let { close(it, "other network") }
        trying = null
        if (reason != LinkReason.Refused) open(now)
    }

    /** The screen went on or off. Asleep it tries less often, because every attempt costs battery. */
    fun onAwake(on: Boolean, now: Long): List<Do> {
        awake = on
        return if (on) onNudge("screen", now) else emptyList()
    }

    /** Something happened that makes it likely that a connection is possible, or worth checking the present one. */
    fun onNudge(why: String, now: Long): List<Do> = act {
        if (!wanted || net == null) return@act
        val line = up
        if (line != null) {
            if (now >= line.deadline()) silent(line, now)
            else if (!line.probing && trying == null && now - line.heardAt >= PROBE_AFTER_MS) {
                line.probing = true
                add(Do.Probe(line.id))
            }
            return@act
        }
        if (trying != null || now - lastTryAt < NUDGE_GAP_MS) return@act
        when (reason) {
            // The server said when to come back.
            LinkReason.Restarting -> return@act
            // Only the person themselves can change something about these.
            LinkReason.Refused, LinkReason.Replaced -> if (why != NUDGE_APP) return@act
            else -> Unit
        }
        attempt = 0
        open(now)
    }

    /** The greeting of the server: connection [id] stands. */
    fun onWelcome(id: Int, keepaliveSec: Int, now: Long): List<Do> = act {
        val line = trying?.takeIf { it.id == id } ?: return@act
        up?.let { close(it, "replaced by a newer one") }
        trying = null
        up = line
        line.since = now
        line.heardAt = now
        line.keepaliveSec = keepaliveSec.coerceIn(5, 3600)
        // When the server insists on another interval there is nothing to find out.
        line.tunable = line.keepaliveSec == line.askedSec
        retryAt = null
        reason = null
        refusedCount = 0
        add(Do.Note("connected", "${line.net.kind.id}, ${line.keepaliveSec} s"))
    }

    /** Anything was heard on connection [id]; [ping] when it was the keep-alive. */
    fun onHeard(id: Int, ping: Boolean, now: Long, wallMs: Long): List<Do> = act {
        val line = up?.takeIf { it.id == id } ?: return@act
        val idleSec = (now - line.heardAt) / 1000
        line.heardAt = now
        line.probing = false
        if (!ping || !line.tunable) return@act
        if (tuner.survived(line.net.kind, idleSec, wallMs)) {
            line.keepaliveSec = tuner.ask(line.net.kind)
            add(Do.Tell(id, line.net.kind, line.keepaliveSec))
        }
    }

    /** Connection [id] ended or could not be opened. */
    fun onClosed(id: Int, why: String, now: Long): List<Do> = act {
        when (id) {
            trying?.id -> {
                trying = null
                if (up == null) reason = LinkReason.Unreachable
                add(Do.Note("failed", why))
                retryLater(now)
            }
            up?.id -> lost(why, now)
        }
    }

    /** The server does not accept the device token. */
    fun onRefused(id: Int, now: Long): List<Do> = act {
        if (id != trying?.id && id != up?.id) return@act
        hangUp("refused")
        reason = LinkReason.Refused
        retryAt = now + REFUSED_DELAYS_MS[refusedCount.coerceAtMost(REFUSED_DELAYS_MS.lastIndex)]
        refusedCount++
        add(Do.Note("refused"))
        add(Do.CheckSession)
    }

    /** The server said good-bye. */
    fun onBye(id: Int, why: String, now: Long): List<Do> {
        if (why == "revoked") return onRefused(id, now)
        return act {
            val line = up?.takeIf { it.id == id } ?: trying?.takeIf { it.id == id } ?: return@act
            val newerComes = line === up && trying != null
            close(line, "bye")
            if (line === up) up = null else trying = null
            if (newerComes) return@act
            add(Do.Note("dropped", "bye: $why"))
            when (why) {
                "restart" -> {
                    reason = LinkReason.Restarting
                    attempt = 0
                    retryAt = now + (chance() * RESTART_SPREAD_MS).toLong()
                }
                "replaced" -> {
                    // Another phone uses the same session. Fighting over it would help nobody.
                    reason = LinkReason.Replaced
                    retryAt = now + (REPLACED_MS shl replacedCount.coerceAtMost(4)).coerceAtMost(SLOWEST_MS)
                    replacedCount++
                }
                else -> {
                    reason = LinkReason.Unreachable
                    retryLater(now)
                }
            }
        }
    }

    /** A question over connection [id] got no answer: it is dead although nobody said so. */
    fun onSilent(id: Int, now: Long): List<Do> = act { up?.takeIf { it.id == id }?.let { silent(it, now) } }

    /** The time asked for by [wake] has come. Harmless when it has not. */
    fun onTime(now: Long): List<Do> = act {
        trying?.takeIf { now - it.startedAt >= OPEN_LIMIT_MS }?.let {
            close(it, "too slow")
            trying = null
            if (up == null) reason = LinkReason.Unreachable
            add(Do.Note("failed", "too slow"))
            retryLater(now)
        }
        up?.takeIf { now >= it.deadline() }?.let { silent(it, now) }
        val due = retryAt
        if (due != null && now >= due && trying == null && wanted && net != null) open(now)
    }

    /** When to call [onTime] next, or null when only an event can change anything. */
    fun wake(): Wake? {
        val candidates = listOfNotNull(
            trying?.let { Wake(it.startedAt + OPEN_LIMIT_MS, false) },
            up?.let { Wake(it.deadline(), true) },
            retryAt?.takeIf { net != null }?.let { Wake(it, true) },
        )
        return candidates.minByOrNull(Wake::at)
    }

    // ------------------------------------------------------------------ rules

    private inline fun act(block: MutableList<Do>.() -> Unit): List<Do> = mutableListOf<Do>().apply(block)

    private fun MutableList<Do>.open(now: Long) {
        val network = net ?: return
        val line = Line(nextId++, network, tuner.ask(network.kind), now)
        trying = line
        retryAt = null
        lastTryAt = now
        add(Do.Open(line.id))
    }

    private fun MutableList<Do>.close(line: Line, why: String) {
        add(Do.Close(line.id, why))
    }

    private fun MutableList<Do>.hangUp(why: String) {
        trying?.let { close(it, why) }
        up?.let { close(it, why) }
        trying = null
        up = null
    }

    private fun MutableList<Do>.lost(why: String, now: Long) {
        val line = up ?: return
        up = null
        add(Do.Note("dropped", "$why, after ${(now - line.since) / 1000} s"))
        if (now - line.since >= STABLE_MS) {
            attempt = 0
            brief = 0
        } else if (++brief <= BRIEF_LINES) {
            // The server can be reached, only the way there is bad. A siren must not wait for minutes because of that,
            // least of all behind the long pauses of an outage. But a way that never lasts must not empty the battery.
            attempt = attempt.coerceAtMost(BRIEF_ATTEMPT)
        }
        if (trying != null) return
        reason = LinkReason.Unreachable
        retryLater(now)
    }

    private fun MutableList<Do>.silent(line: Line, now: Long) {
        close(line, "silent")
        up = null
        tuner.died(line.net.kind, wallForTuner)
        add(Do.Note("silent", "nothing heard for ${(now - line.heardAt) / 1000} s"))
        reason = LinkReason.Silent
        if (trying == null) {
            attempt = 0
            open(now)
        }
    }

    /** Set by the owner before every event, because the tuner remembers dates. */
    var wallForTuner: Long = 0

    private fun retryLater(now: Long) {
        val delays = if (awake) AWAKE_DELAYS_S else ASLEEP_DELAYS_S
        val base = delays[attempt.coerceAtMost(delays.lastIndex)] * 1000L
        attempt++
        retryAt = now + base + (base * 0.3 * chance()).toLong()
    }

    companion object {
        /** The nudge that comes from the person opening the app. */
        const val NUDGE_APP = "app"

        /** How long after a missed ping the connection counts as dead. */
        const val GRACE_MS = 60_000L

        /** A connection attempt including the greeting may take this long. */
        const val OPEN_LIMIT_MS = 25_000L
        private const val PROBE_AFTER_MS = 45_000L
        private const val NUDGE_GAP_MS = 3_000L
        private const val STABLE_MS = 60_000L
        private const val BRIEF_LINES = 20

        /** The place of 10 s among the pauses. */
        private const val BRIEF_ATTEMPT = 3
        private const val RESTART_SPREAD_MS = 20_000
        private const val REPLACED_MS = 60_000L
        private const val SLOWEST_MS = 15 * 60_000L
        private val AWAKE_DELAYS_S = intArrayOf(1, 2, 5, 10, 30, 60, 120)
        private val ASLEEP_DELAYS_S = intArrayOf(1, 2, 5, 10, 30, 60, 120, 120, 300, 300, 600, 900)
        private val REFUSED_DELAYS_MS = longArrayOf(60_000, 5 * 60_000L, 15 * 60_000L, 3600_000L, 6 * 3600_000L)
    }
}
