package online.fambrella.core.internal.link

import java.time.Instant
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.addJsonObject
import online.fambrella.core.DeviceSession
import online.fambrella.core.HttpResult
import online.fambrella.core.LinkReason
import online.fambrella.core.LinkState
import online.fambrella.core.NetworkKind
import online.fambrella.core.int
import online.fambrella.core.internal.WakeLocks
import online.fambrella.core.internal.net.Http
import online.fambrella.core.internal.net.Way
import online.fambrella.core.internal.store.Notes
import online.fambrella.core.long
import online.fambrella.core.obj
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import online.fambrella.core.time
import online.fambrella.core.toIso
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener

/**
 * The permanent connection to the server. [LinkMachine] decides; this class owns the sockets, the timers and the
 * locks, all on one thread of its own, so that no amount of other work can delay it.
 */
internal class LinkClient(
    http: () -> OkHttpClient,
    private val scope: CoroutineScope,
    private val session: () -> DeviceSession?,
    private val elapsed: () -> Long,
    private val wall: () -> Long,
    private val serverNow: () -> Instant,
    private val locks: WakeLocks,
    private val host: Host,
) : Way {
    /** What the link needs from the core. Called on the thread of the link: hand over, never work there. */
    interface Host : Notes {
        /** What this phone says about itself in the first frame, beside network and interval. */
        fun hello(): JsonObject

        /** The connection stands. */
        fun onWelcome(serverTime: Instant?, configVersion: Long?, live: JsonObject?)

        /** An envelope arrived. It has to be confirmed within two seconds. */
        fun onEnvelope(envelope: JsonObject)

        /** The server was heard and the radio is awake: the best moment for everything that is due. */
        fun onPing()

        /** When the server was heard, to be kept for after a restart. */
        fun onHeard(at: Instant)

        /** Nothing was heard for a while: ask the server something. */
        fun onDoubt()

        /** The server does not accept this phone any more. */
        fun onRefused()

        /** Wake the phone at this time (since it was switched on), or not at all. */
        fun setAlarm(at: Long?)

        /** The best interval per kind of network has changed. */
        fun onLearned(learned: Map<NetworkKind, KeepaliveTuner.Learned>)
    }

    private val thread = Executors.newSingleThreadExecutor { Thread(it, "fb-link") }.asCoroutineDispatcher()
    private val sockets = HashMap<Int, Socket>()
    private val callIds = AtomicLong()
    private val _state = MutableStateFlow(LinkState(false, serverNow(), LinkReason.SignedOut))

    // Handshakes may take longer than ordinary calls. The keep-alive is our own, see docs/api/device.md.
    private val client by lazy {
        http().newBuilder().callTimeout(20, TimeUnit.SECONDS).pingInterval(0, TimeUnit.SECONDS).build()
    }

    // Only touched on [thread].
    private var tuner = KeepaliveTuner()
    private var machine = LinkMachine(tuner)
    private var timer: Job? = null
    private var alarmAt: Long? = null
    private var connecting: WakeLocks.Held? = null

    /** The connection that stands. */
    @Volatile
    private var current: Socket? = null

    val state: StateFlow<LinkState> = _state.asStateFlow()

    /** The interval the present connection uses, or null. For the diary and tests. */
    val keepaliveSec: Int? get() = machine.keepaliveSec

    // ------------------------------------------------------------------ what the core says

    /** Uses what was known before the last restart. Call it before anything else. */
    fun restore(learned: Map<NetworkKind, KeepaliveTuner.Learned>, heardAt: Instant?) {
        _state.update { it.copy(heardAt = heardAt) }
        scope.launch(thread) {
            if (sockets.isEmpty() && learned.isNotEmpty()) {
                tuner = KeepaliveTuner(learned)
                machine = LinkMachine(tuner)
            }
        }
    }

    /** Forgets when the server was last heard, for sign-out. */
    fun forget() = _state.update { it.copy(heardAt = null) }

    /** Whether there should be a connection, and why not. */
    fun setWanted(on: Boolean, why: LinkReason = LinkReason.SignedOut) = event { onWanted(on, it, why) }

    /** Starts over with other credentials. */
    fun restart() {
        event { onWanted(false, it) }
        event { onWanted(true, it) }
    }

    fun setNetwork(net: LinkMachine.Net?) = event { onNetwork(it, net) }

    /** The screen went on or off. */
    fun setAwake(on: Boolean) = event { onAwake(on, it) }

    /** Something happened that makes a look worthwhile. */
    fun nudge(why: String) = event { onNudge(why, it) }

    /** Does what is due by now, above all when an alarm has rung. Returns when everything that follows has begun. */
    suspend fun look() = withContext(thread) {
        alarmAt = null
        step { onTime(it) }
    }

    /** Confirms envelopes over the connection that stands. False when there is none. */
    fun confirm(ids: List<String>, state: String): Boolean {
        val socket = current ?: return false
        return socket.send(
            buildJsonObject {
                put("type", "receipts")
                putJsonArray("items") {
                    for (id in ids) addJsonObject {
                        put("id", id)
                        put("state", state)
                        put("at", serverNow().toIso())
                    }
                }
            },
        )
    }

    /** A device call over the connection. Null when there is none or the call is too big for it. */
    override suspend fun call(path: String, body: JsonElement?): HttpResult? {
        val socket = current ?: return null
        val id = callIds.incrementAndGet().toString()
        val text = buildJsonObject {
            put("type", "call")
            put("id", id)
            put("method", if (body == null) "GET" else "POST")
            put("path", path)
            put("body", body ?: JsonNull)
        }.toString()
        if (text.length > MAX_FRAME) return null
        val answer = CompletableDeferred<HttpResult>()
        val startedAt = elapsed()
        socket.calls[id] = answer
        try {
            if (socket.closed || !socket.ws.send(text)) return HttpResult.Unreachable("closing")
            return withTimeoutOrNull(CALL_MS) { answer.await() } ?: run {
                // Nothing at all was heard meanwhile: the connection is dead and nobody has told us.
                if (socket.heardAt < startedAt) event { onSilent(socket.id, it) }
                HttpResult.Unreachable("no answer")
            }
        } finally {
            socket.calls.remove(id)
        }
    }

    // ------------------------------------------------------------------ carrying out

    private fun event(block: LinkMachine.(now: Long) -> List<LinkMachine.Do>) {
        scope.launch(thread) { step(block) }
    }

    private fun step(block: LinkMachine.(now: Long) -> List<LinkMachine.Do>) {
        machine.wallForTuner = wall()
        val learned = tuner.snapshot()
        machine.block(elapsed()).forEach(::carryOut)
        if (tuner.snapshot() != learned) host.onLearned(tuner.snapshot())
        publish()
        plan()
    }

    private fun carryOut(todo: LinkMachine.Do) {
        when (todo) {
            is LinkMachine.Do.Open -> open(todo.id)
            is LinkMachine.Do.Close -> sockets.remove(todo.id)?.let { socket ->
                if (socket === current) current = null
                socket.end("closed")
                socket.ws.close(1000, null)
                // Whoever does not say good-bye soon is not there any more.
                scope.launch(thread) {
                    delay(3000)
                    socket.ws.cancel()
                }
            }
            is LinkMachine.Do.Probe -> host.onDoubt()
            is LinkMachine.Do.Tell -> sockets[todo.id]?.send(
                buildJsonObject {
                    put("type", "network")
                    put("network", todo.kind.id)
                    put("keepaliveSec", todo.keepaliveSec)
                },
            )
            LinkMachine.Do.CheckSession -> host.onRefused()
            is LinkMachine.Do.Note -> host.note(todo.event, todo.detail)
        }
    }

    private fun open(id: Int) {
        val session = session()
        val url = session?.let { Http.url(it, "/device/ws") }
        if (session == null || url == null) {
            event { onClosed(id, "bad address", it) }
            return
        }
        val request = Request.Builder().url(url).header("Authorization", "Device ${session.deviceToken}").build()
        val socket = Socket(id)
        sockets[id] = socket
        socket.ws = client.newWebSocket(request, socket)
    }

    private fun publish() {
        val before = _state.value
        val connected = machine.upId != null
        current = if (connected) sockets[machine.upId] else null
        if (connected == before.connected && machine.reason == before.reason) return
        val same = connected == before.connected && before.reason !in ended && machine.reason !in ended
        _state.update { LinkState(connected, if (same) before.since else serverNow(), machine.reason, it.heardAt) }
    }

    /** Sees to it that somebody looks again in time, awake or asleep. */
    private fun plan() {
        timer?.cancel()
        val now = elapsed()
        val wake = machine.wake()
        // While something is about to happen the phone stays awake for it: that is cheaper than an alarm.
        val stayUntil = machine.tryingSince?.let { it + WakeLocks.MAX_MS }
            ?: wake?.takeIf { machine.upId == null && it.at - now < WakeLocks.MAX_MS }?.let { it.at + 1_000 }
        val held = connecting
        connecting = stayUntil?.takeIf { it > now }?.let { locks.take(it - now) }
        held?.release()
        if (wake == null) return arm(null)
        timer = scope.launch(thread) {
            delay((wake.at - now).coerceAtLeast(0))
            step { onTime(it) }
        }
        arm(wake.at.takeIf { stayUntil == null || it > stayUntil })
    }

    private fun arm(at: Long?) {
        val armed = alarmAt
        if (at == armed) return
        // Every ping moves the time a little. Ringing a few seconds early is harmless, setting alarms is not free.
        if (at != null && armed != null && armed > elapsed() && at - armed in 0..EARLY_MS) return
        alarmAt = at
        host.setAlarm(at)
    }

    // ------------------------------------------------------------------ frames

    private fun onFrame(socket: Socket, text: String) {
        val frame = parseJsonObject(text)
        val type = frame?.text("type")
        if (type == "welcome") return onWelcome(socket, frame)
        step { onHeard(socket.id, ping = type == "ping", it, wall()) }
        when (type) {
            "ping" -> {
                socket.send(pong)
                heard()
                host.onPing()
            }
            "envelope" -> frame.obj("envelope")?.let(host::onEnvelope)
            "result" -> {
                val id = frame.text("id") ?: return
                val body = frame["body"]?.takeIf { it !is JsonNull }
                socket.calls[id]?.complete(Http.answer(frame.int("status") ?: 500, body))
            }
            "bye" -> step { onBye(socket.id, frame.text("reason").orEmpty(), it) }
            // Newer servers may say more than this app understands.
            else -> Unit
        }
    }

    private fun onWelcome(socket: Socket, frame: JsonObject) {
        val asked = machine.asked(socket.id)?.second ?: KeepaliveTuner.START
        step { onWelcome(socket.id, frame.int("keepaliveSec") ?: asked, it) }
        if (current !== socket) return
        host.onWelcome(frame.time("serverTime"), frame.long("configVersion"), frame.obj("live"))
        // Only now, because the server has just set our clock.
        heard()
    }

    private fun heard() {
        val now = serverNow()
        _state.update { it.copy(heardAt = now) }
        host.onHeard(now)
    }

    private fun hello(id: Int): JsonObject? {
        val (kind, seconds) = machine.asked(id) ?: return null
        return buildJsonObject {
            put("type", "hello")
            put("v", 1)
            put("network", kind.id)
            put("keepaliveSec", seconds)
            for ((key, value) in host.hello()) put(key, value)
        }
    }

    /** One WebSocket. Its methods are called by OkHttp on threads of its own and hand everything over. */
    private inner class Socket(val id: Int) : WebSocketListener() {
        @Volatile
        lateinit var ws: WebSocket
        val calls = ConcurrentHashMap<String, CompletableDeferred<HttpResult>>()
        private val frames = Frames()

        @Volatile
        var closed = false

        @Volatile
        var heardAt = 0L

        fun send(frame: JsonObject): Boolean = !closed && ws.send(frame.toString())

        /** Nobody needs to wait for an answer any longer. */
        fun end(why: String) {
            closed = true
            calls.values.forEach { it.complete(HttpResult.Unreachable(why)) }
        }

        override fun onOpen(webSocket: WebSocket, response: Response) {
            scope.launch(thread) { hello(id)?.let { webSocket.send(it.toString()) } }
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
            // The phone may only be awake because of this very frame.
            val held = locks.take()
            heardAt = elapsed()
            // Not before the greeting: that sets the clock, and the clock decides whether an envelope came too late.
            frames.add(text, first = current === this && Frames.isUrgent(text))
            scope.launch(thread) {
                try {
                    val next = frames.next()
                    if (!closed) onFrame(this@Socket, next)
                } finally {
                    held.release()
                }
            }
        }

        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            webSocket.close(1000, null)
            gone("closed with $code", refused = code == REVOKED)
        }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = gone("closed with $code", refused = code == REVOKED)

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            val status = response?.code
            gone(if (status == null) t.javaClass.simpleName else "answer $status", refused = status == 401)
        }

        private fun gone(why: String, refused: Boolean) {
            val held = locks.take()
            scope.launch(thread) {
                try {
                    end(why)
                    if (sockets.remove(id) == null) return@launch
                    if (this@Socket === current) current = null
                    step { if (refused) onRefused(id, it) else onClosed(id, why, it) }
                } finally {
                    held.release()
                }
            }
        }
    }

    private companion object {
        const val MAX_FRAME = 64 * 1024
        const val CALL_MS = 10_000L
        const val EARLY_MS = 20_000L
        const val REVOKED = 4401

        /** After these the time without a connection counts anew. */
        val ended = setOf(LinkReason.SignedOut, LinkReason.Paused)
        val pong = buildJsonObject { put("type", "pong") }
    }
}
