package online.fambrella.core.internal.account

import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import online.fambrella.core.DeviceConfig
import online.fambrella.core.DeviceStorage
import online.fambrella.core.HttpResult
import online.fambrella.core.LiveRequest
import online.fambrella.core.internal.guarded
import online.fambrella.core.internal.store.Notes
import online.fambrella.core.parseJsonObject

/** Keeps the configuration: on disk, up to date, and the request for frequent positions that belongs to it. */
internal class ConfigKeeper(
    private val files: DeviceStorage,
    private val scope: CoroutineScope,
    private val now: () -> Instant,
    private val ask: suspend () -> HttpResult,
    private val host: Host,
) {
    /** What the keeper needs from the core. */
    interface Host : Notes {
        /** A new configuration is in force. */
        suspend fun onNew(config: DeviceConfig)
    }

    private val turn = Mutex()
    private val _config = MutableStateFlow<DeviceConfig?>(null)
    private val _live = MutableStateFlow<LiveRequest?>(null)
    private var liveEnd: Job? = null
    private var chase: Job? = null

    /** A version the server has mentioned and we do not have yet. */
    @Volatile
    private var announced: Long? = null

    val config: StateFlow<DeviceConfig?> = _config.asStateFlow()
    val live: StateFlow<LiveRequest?> = _live.asStateFlow()

    /** Reads the last one from disk. */
    suspend fun load() {
        val saved = guarded(::failed) { files.read(FILE) } ?: return
        val config = DeviceConfig.parse(parseJsonObject(String(saved))) ?: return
        _config.value = config
        setLive(config.tracking.live)
    }

    /** The server has mentioned a version. Fetches the configuration when ours is another one. */
    fun hint(version: Long?) {
        if (version == null || version == _config.value?.version) return
        announced = version
        catchUp()
    }

    /** Fetches what was announced and has not arrived yet, with patience. */
    fun catchUp() {
        synchronized(this) {
            if (announced == null || chase?.isActive == true) return
            chase = scope.launch {
                for (pause in PAUSES_MS) {
                    delay(pause)
                    turn.withLock { if (announced != null) take(ask()) }
                    // Decided together with the question above, so that no announcement falls in between.
                    if (synchronized(this@ConfigKeeper) { (announced == null).also { if (it) chase = null } }) break
                }
            }
        }
    }

    /** Fetches what was announced, and waits for it. */
    suspend fun arrive() {
        turn.withLock { if (announced != null) take(ask()) }
    }

    /** Fetches it now. Null when the server cannot be reached. */
    suspend fun fetch(): DeviceConfig? = turn.withLock { take(ask()) }

    /** Takes over what the server says about frequent positions. Ends by itself. */
    fun setLive(request: LiveRequest?) {
        val valid = request?.takeIf { it.until > now() }
        synchronized(this) {
            if (valid == _live.value) return
            liveEnd?.cancel()
            _live.value = valid
            liveEnd = valid?.let {
                scope.launch {
                    // In small steps, because this clock stands still while the phone sleeps.
                    while (it.until > now()) delay(Duration.between(now(), it.until).toMillis().coerceIn(1, 60_000))
                    _live.compareAndSet(it, null)
                }
            }
        }
    }

    /** Forgets everything, for sign-out. */
    suspend fun clear() = turn.withLock {
        chase?.cancel()
        announced = null
        setLive(null)
        _config.value = null
        guarded(::failed) { files.delete(FILE) }
    }

    private suspend fun take(answer: HttpResult): DeviceConfig? {
        val fresh = DeviceConfig.parse(answer.json) ?: return null
        // Another one may have been announced while this one was on its way.
        if ((announced ?: 0) <= fresh.version) announced = null
        val known = _config.value?.version == fresh.version
        guarded(::failed) { files.write(FILE, fresh.raw.toString().toByteArray()) }
        _config.value = fresh
        setLive(fresh.tracking.live)
        if (!known) host.note("configuration", "version ${fresh.version}")
        guarded(::failed) { host.onNew(fresh) }
        return fresh
    }

    private fun failed(e: Throwable) = host.note("error", "configuration: ${e.javaClass.simpleName}")

    private companion object {
        const val FILE = "config"
        val PAUSES_MS = longArrayOf(0, 5_000, 30_000, 120_000)
    }
}
