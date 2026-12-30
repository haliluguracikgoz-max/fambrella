package online.fambrella.core.internal.account

import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.ActivityKind
import online.fambrella.core.DeviceConfig
import online.fambrella.core.HttpResult
import online.fambrella.core.OutboundQueue
import online.fambrella.core.internal.WakeLocks
import online.fambrella.core.internal.store.Notes
import online.fambrella.core.toIso

/** Tells the server that this phone is alive, and when the person last did something. */
internal class Vitals(
    private val scope: CoroutineScope,
    private val elapsed: () -> Long,
    private val locks: WakeLocks?,
    private val queue: OutboundQueue,
    private val host: Host,
) {
    /** What the signs of life need from the core. */
    interface Host : Notes {
        /** The configuration in force. */
        fun config(): DeviceConfig?

        /** Sends what has to arrive before a sign of life. Usually that is nothing. */
        suspend fun prepare()

        /** What a sign of life says. */
        fun facts(): JsonObject

        /** Sends a sign of life. It is worthless later, so nobody tries again. */
        suspend fun send(facts: JsonObject): HttpResult

        /** The server has received one. */
        fun onSent()

        /** Remembers when the person last did something. Returns false when something newer is known. */
        fun remember(at: Instant): Boolean
    }

    private val turn = Mutex()

    @Volatile
    private var sentAt: Long? = null

    @Volatile
    private var askedFor = false

    @Volatile
    private var toldAt: Long? = null

    /** What was told then, and which question was open. */
    @Volatile
    private var told: Pair<ActivityKind, String?>? = null

    /** Sends one when the last one is a quarter of an hour old. [toleranceMs] is for good moments that come early. */
    suspend fun ifDue(toleranceMs: Long = 0) {
        if (isDue(toleranceMs)) turn.withLock { if (isDue(toleranceMs)) send() }
    }

    /** How long until the next one is due; a whole period when it is due already, because then it is being sent. */
    fun restMs(toleranceMs: Long = 0): Long {
        val rest = (sentAt ?: return PERIOD_MS) + PERIOD_MS - elapsed()
        return if (rest > toleranceMs) rest else PERIOD_MS
    }

    /** Sends one and waits for the answer. */
    suspend fun sendNow() = turn.withLock { send() }

    /** Sends one now. Several wishes at the same time become one. */
    fun now(why: String) {
        synchronized(this) {
            if (askedFor) return
            askedFor = true
        }
        host.note("sign of life", why)
        val held = locks?.take()
        scope.launch {
            try {
                turn.withLock {
                    askedFor = false
                    send()
                }
            } finally {
                held?.release()
            }
        }
    }

    /** The person did something. */
    fun onActivity(kind: ActivityKind, at: Instant) {
        if (!host.remember(at)) return
        val config = host.config() ?: return
        // Somebody is worried and looks at the screen right now.
        val question = config.summary?.question?.checkinId
        val worried = question != null
        if (!worried && !config.inactivityEnabled) return
        val gap = if (worried) WORRIED_GAP_MS else GAP_MS
        // What was told before the question does not answer it, and a button says more than the touch that pressed it.
        val isNews = (worried && told?.second != question) || (kind == ActivityKind.Answer && told?.first != kind)
        if (!isNews) toldAt?.let { if (elapsed() - it < gap) return }
        toldAt = elapsed()
        told = kind to question
        val body = buildJsonObject {
            put("at", at.toIso())
            put("kind", kind.id)
        }
        queue.enqueue("/device/activity", body, key = "activity", expiresAt = at.plus(LIFE), urgent = worried, replace = true)
    }

    /** Forgets everything, for sign-out. */
    fun clear() {
        sentAt = null
        toldAt = null
        told = null
    }

    private fun isDue(toleranceMs: Long) = sentAt.let { it == null || elapsed() - it >= PERIOD_MS - toleranceMs }

    private suspend fun send() {
        withTimeoutOrNull(PREPARE_MS) { host.prepare() }
        // That may have lasted longer than the lock of whoever asked for this.
        val held = locks?.take()
        try {
            val startedAt = elapsed()
            if (!host.send(host.facts()).ok) return
            sentAt = startedAt
            host.onSent()
        } finally {
            held?.release()
        }
    }

    companion object {
        /** The server worries when it hears nothing for longer. */
        const val PERIOD_MS = 15 * 60_000L
        private const val PREPARE_MS = 20_000L
        private const val GAP_MS = 10 * 60_000L
        private const val WORRIED_GAP_MS = 20_000L

        /** Later the news is worthless: a new sign of life says the same. */
        private val LIFE = Duration.ofHours(1)
    }
}
