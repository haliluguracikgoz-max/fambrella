package online.fambrella.location

import android.content.Context
import android.content.Intent
import android.location.LocationManager
import android.os.SystemClock
import android.util.Log
import java.time.Duration
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.ActivityKind
import online.fambrella.core.AlertPort
import online.fambrella.core.FbCoreApi
import online.fambrella.core.LocPoint
import online.fambrella.core.LocationPort
import online.fambrella.core.isSignedIn
import online.fambrella.core.toIso
import online.fambrella.location.crash.Sensitivity

/**
 * Lives as long as the process and brings the parts of this plugin together: what the server, the person and Android
 * say goes in, and what follows from it comes out as [situation], [pace] and the line in the ongoing notification.
 * The decisions themselves are made in classes that know no Android and have tests.
 */
@OptIn(ExperimentalCoroutinesApi::class)
internal class Hub(private val core: FbCoreApi) : LocationPort {
    val context: Context = core.storage.context
    val sensor = MotionSensor(context)
    val source = FixSource(context, ::note)

    private val memory = Memory(core)
    private val fences = FenceKeeper(context, source, ::note)

    private val _situation = MutableStateFlow(Situation())
    private val _pace = MutableStateFlow(Pace())
    private val _line = MutableStateFlow<String?>(null)
    private val _outlook = MutableStateFlow(Outlook())
    private val _rest = MutableStateFlow<Rest?>(null)
    private val newest = MutableStateFlow<LocPoint?>(null)

    /** From when on it is worth listening for steps again. */
    @Volatile
    private var listenAt = 0L
    private val isMoving = MutableStateFlow(false)
    private val alert = MutableStateFlow<AlertPort?>(null)
    private val lookAgain = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    /** The line on the disk. Only touched by [look]. */
    private var keptLine: String? = null

    /** What decides whether this phone looks for positions. */
    val situation: StateFlow<Situation> get() = _situation

    /** How often and how exactly it looks. */
    val pace: StateFlow<Pace> get() = _pace

    /** The line in the ongoing notification. */
    val line: StateFlow<String?> get() = _line

    /** What the app shows. */
    val outlook: StateFlow<Outlook> get() = _outlook

    /** Where the phone lies, also from before a restart, or null while it is on its way. */
    val rest: StateFlow<Rest?> get() = _rest

    /** A circle was left. */
    val leftFence = Channel<Unit>(Channel.CONFLATED)

    /** True while the worker looks for positions. The worker sets it. */
    val isRunning = MutableStateFlow(false)

    /** Whether the worker should. */
    val isWanted: StateFlow<Boolean> = situation.map { it.isWanted }.stateIn(core.scope, SharingStarted.Eagerly, false)

    /** Whether it matters what happens to the phone, see [Situation.isAttended]. */
    val isAttended: StateFlow<Boolean> =
        situation.map { it.isAttended }.stateIn(core.scope, SharingStarted.Eagerly, false)

    /** How easily an impact is taken for a crash. */
    val sensitivity: Sensitivity get() = Sensitivity.of(core.config.value?.crash?.sensitivity.orEmpty())

    private val courier = Courier(
        core,
        isWatched = combine(isRunning, pace) { isRunning, pace -> isRunning && pace.isWatched }
            .stateIn(core.scope, SharingStarted.Eagerly, false),
    )

    /** Starts to work. Call it once. */
    fun start() {
        core.onClear(::clear)
        // The server takes the last place it knows for the place at that moment.
        core.beforeSignOfLife(courier::flush)
        core.scope.launch {
            core.awaitReady()
            // The parts of the app start one after the other on the main thread. Behind this line all of them are there.
            withContext(Dispatchers.Main) {}
            alert.value = core.ports.alert
            memory.place()?.let {
                newest.value = it.point
                _rest.value = it.rest
            }
            keptLine = memory.line()
            courier.start()
            core.scope.launch { fences.keep(wantedFences()) }
            core.scope.launch { rememberPlace() }
            signs().conflate().collect { look() }
        }
    }

    /** Looks again at everything, because something may have changed that nobody tells. */
    fun refresh() {
        lookAgain.tryEmit(Unit)
    }

    private suspend fun clear() {
        newest.value = null
        _rest.value = null
        keptLine = null
        memory.clear()
        // The last one, because it may still be waiting for an answer.
        courier.clear()
    }

    // ------------------------------------------------------------------ what is going on

    /** Everything that may change the [situation]. */
    private fun signs(): Flow<Any?> = merge(
        lookAgain, core.session, core.leaving, core.config, core.live, core.paused, core.appVisible,
        core.guards.states, core.service.running, isRunning, isMoving, fences.isWatching, pings(),
        alert.flatMapLatest { it?.sos ?: flowOf(null) },
        alert.flatMapLatest { it?.quiet ?: flowOf(false) },
        context.broadcasts(
            LocationManager.MODE_CHANGED_ACTION, LocationManager.PROVIDERS_CHANGED_ACTION, Intent.ACTION_USER_UNLOCKED,
            Intent.ACTION_POWER_CONNECTED, Intent.ACTION_POWER_DISCONNECTED,
        ),
    )

    private suspend fun look() {
        alert.value = core.ports.alert
        val config = core.config.value
        val access = Access.of(context)
        val before = _situation.value
        val now = Situation(
            isSignedIn = core.session.value != null,
            isPaused = core.paused.value,
            isOff = config?.off == true,
            isLeaving = core.leaving.value,
            isTracked = config?.tracking?.enabled == true,
            viewers = config?.tracking?.viewerCount ?: 0,
            isLive = core.live.value != null,
            hasSos = alert.value?.sos?.value != null,
            detectsCrashes = config?.crash?.enabled == true,
            mayExactly = access.exactly,
            mayRoughly = access.roughly,
            mayAlways = access.always,
            isLocationOn = access.isOn,
            hasGoogle = source.hasGoogle,
            isAppVisible = core.appVisible.value,
            isRunning = isRunning.value,
        )
        // The worker reads the pace when it starts, so that comes first.
        _pace.value = paceIn(now, access)
        _situation.value = now
        if (before.isAttended && before.isLocationOn != now.isLocationOn) {
            core.guards.refresh()
            core.signOfLife(if (now.isLocationOn) "location is on" else "location is off")
        }
        tell(now)
    }

    /** Puts it into words for the notification and for the app. */
    private suspend fun tell(now: Situation) {
        if (alert.value?.quiet?.value == true && !now.isLeaving) {
            // Nothing on this phone may look different from before the silent SOS, also not after a restart.
            _line.value = keptLine
            return
        }
        val text = now.line?.textIn(core.localized(context))
        _line.value = text
        _outlook.value = Outlook.of(now, isMoving.value, core.service.running.value)
        if (text != keptLine) {
            keptLine = text
            memory.keepLine(text)
        }
    }

    private fun paceIn(now: Situation, access: Access): Pace {
        val usual = Pace()
        val tracking = core.config.value?.tracking
        val battery = core.device.battery()
        return Pace(
            everySec = tracking?.movingIntervalSec ?: usual.everySec,
            everyM = tracking?.movingDistanceM ?: usual.everyM,
            restSec = tracking?.stillHeartbeatMin?.times(60) ?: usual.restSec,
            liveSec = core.live.value?.intervalSec,
            sos = now.hasSos,
            crash = now.detectsCrashes,
            shared = now.isShared,
            precise = now.mayExactly,
            thrifty = !battery.charging && battery.pct <= THRIFTY_PCT,
            hasSensor = sensor.exists,
            hasFences = fences.isWatching.value && access.hasNetwork,
        )
    }

    /** Whenever the server was heard, at most once a minute. The radio is awake then, and everybody can use that. */
    fun pings(): Flow<Unit> {
        var last = -PING_PAUSE_MS
        return core.link.filter { it.connected }.map { it.heardAt }.distinctUntilChanged().filter {
            val now = SystemClock.elapsedRealtime()
            (now - last >= PING_PAUSE_MS).also { isNext -> if (isNext) last = now }
        }.map {}
    }

    // ------------------------------------------------------------------ from the tracker

    /** Takes a position to the server. */
    fun keep(fix: Fix, motion: Motion, source: Source) {
        val point = fix.toPoint(motion, source)
        know(point)
        courier.take(point, urgent = pace.value.isWatched || core.config.value?.geofences.orEmpty().isNearEdge(fix.spot))
    }

    /** Whatever waits should go now. */
    fun hurry() = courier.hurry()

    /** The phone lies at [rest], or it is on its way. */
    fun onMoved(rest: Rest?, isMoving: Boolean) {
        _rest.value = rest
        this.isMoving.value = isMoving
    }

    /**
     * The phone is carried or driven about. It counts as a sign of life only when somebody walks with it, and only a
     * family that wants to know when somebody is quiet needs an answer.
     */
    fun onStirred() {
        val now = SystemClock.elapsedRealtime()
        if (core.config.value?.inactivityEnabled != true || now < listenAt) return
        listenAt = now + LISTEN_AGAIN_MS
        core.scope.launch {
            val walks = sensor.feelsSteps()
            note(if (walks) "somebody walks with it" else "moved, but nobody walks with it")
            if (!walks) return@launch
            listenAt = SystemClock.elapsedRealtime() + WALKED_MS
            core.reportActivity(ActivityKind.Motion)
        }
    }

    /** Nobody looks for positions any more, so from now on nobody knows whether the phone still lies there either. */
    fun onStopped() {
        isMoving.value = false
        _rest.update { it?.copy(isSure = false) }
        courier.hurry()
    }

    /** The car has crashed, as far as the sensors can tell. */
    fun onCrash() {
        val alert = alert.value ?: return note("crash: nobody to tell")
        // Whoever has called for help already needs no countdown, and a silent SOS has to stay silent.
        if (alert.sos.value == null && !alert.quiet.value) alert.startCrashCountdown()
    }

    /** A line for the log. Never a position. */
    fun note(text: String) {
        Log.i("fb_location", text)
    }

    // ------------------------------------------------------------------ positions for others

    override fun last(): LocPoint? = newest.value

    override suspend fun current(timeout: Duration): LocPoint? {
        val last = last()
        val isFresh = last != null && last.accuracy <= GOOD_M &&
            Duration.between(last.at, core.now()).toMillis() <= FRESH_MS
        if (isFresh) return last
        return fresh(null, timeout.toMillis())?.toPoint(Motion.Unknown, Source.Manual)?.also(::know) ?: last
    }

    /** Where the phone is now: [seen] when that is good enough, or else the best position that comes in time. */
    private suspend fun fresh(seen: Fix?, timeoutMs: Long): Fix? {
        fun isGood(fix: Fix) = fix.accuracy <= GOOD_M && SystemClock.elapsedRealtime() - fix.at <= FRESH_MS
        if (seen != null && isGood(seen)) return seen
        val access = Access.of(context)
        if (!access.roughly || !access.isOn) return seen
        val found = source.best(timeoutMs, ::isGood)
        // A phone that lies in its place is best described by that place, which was measured at leisure.
        val place = rest.value?.takeIf { it.isSure } ?: return found ?: seen
        val isThere = found == null || place.sideOf(found) != Side.Away && place.fix.accuracy <= found.accuracy
        return if (isThere) place.fix.copy(at = SystemClock.elapsedRealtime()) else found
    }

    private fun know(point: LocPoint) {
        if (newest.value.let { it == null || it.at < point.at }) newest.value = point
    }

    private fun Fix.toPoint(motion: Motion, source: Source) =
        toPoint(motion, source, core.now(), SystemClock.elapsedRealtime())

    /** After a restart the phone should know where it was. Writing every step down would only wear out the storage. */
    private suspend fun rememberPlace() = combine(newest, rest) { point, rest -> point to rest }.drop(1).conflate()
        .collect { (point, rest) ->
            memory.keepPlace(point ?: return@collect, rest)
            delay(REMEMBER_MS)
        }

    /** The phone is being switched off: everything has to be on the disk in a moment, or better at the server. */
    suspend fun onPowerOff() {
        courier.store()
        courier.hurry()
        newest.value?.let { memory.keepPlace(it, rest.value) }
    }

    // ------------------------------------------------------------------ places

    /** The circles that Google should watch, or null while it cannot. */
    private fun wantedFences(): Flow<List<Fence>?> =
        combine(situation, core.config, rest, lookAgain.onStart { emit(Unit) }) { now, config, rest, _ ->
            when {
                !now.mayExactly || !now.mayAlways || !now.isLocationOn || !now.hasGoogle -> null
                else -> {
                    val here = rest?.fix?.spot ?: newest.value?.let { Spot(it.lat, it.lng) }
                    val places = config?.geofences.orEmpty().takeIf { now.isInUse }.orEmpty()
                    Fence.of(places, rest.takeIf { now.isWanted }, here, sensor.exists)
                }
            }
        }.distinctUntilChanged()

    /** Google can no longer watch, and has forgotten everything. */
    fun onFencesLost() = fences.forget()

    /** The circles [ids] were crossed. [seen] is where the phone was when Google noticed. */
    suspend fun onCrossed(ids: List<String>, isArrival: Boolean, seen: Fix?) {
        if (!isArrival) leftFence.trySend(Unit)
        // Google may tell of a circle that nobody has wanted for a while, because the family has removed the place, the
        // licence has ended or the person has signed out.
        val config = core.config.value?.takeIf { !it.off && core.isSignedIn && !core.paused.value } ?: return
        val places = ids.filter { id -> config.geofences.any { it.placeId == id } }
        if (places.isEmpty()) return
        val point = fresh(seen, FENCE_FIX_MS)?.toPoint(Motion.Unknown, Source.Geofence)?.also(::know)
        note("${if (isArrival) "entered" else "left"} ${places.size} places")
        if (point != null) courier.take(point, urgent = true)
        courier.take(
            places.map { id ->
                buildJsonObject {
                    put("placeId", id)
                    put("kind", if (isArrival) "enter" else "exit")
                    put("at", (point?.at ?: core.now()).toIso())
                    put("point", point?.toJson() ?: JsonNull)
                }
            },
        )
    }

    private companion object {
        /** From here on being reachable is worth more than a detailed track. */
        const val THRIFTY_PCT = 10
        const val PING_PAUSE_MS = 60_000L
        const val REMEMBER_MS = 2 * 60_000L

        /** After steps the core has news for ten minutes. Without any it is tried again sooner. */
        const val WALKED_MS = 10 * 60_000L
        const val LISTEN_AGAIN_MS = 4 * 60_000L

        /** A position that needs no better one. */
        const val GOOD_M = 30f
        const val FRESH_MS = 15_000L

        const val FENCE_FIX_MS = 6_000L
    }
}
