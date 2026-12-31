package online.fambrella.core.internal

import android.app.Activity
import android.app.Notification
import android.app.PendingIntent
import android.content.BroadcastReceiver.PendingResult
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.startup.AppInitializer
import androidx.startup.InitializationProvider
import androidx.startup.Initializer
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.Locale
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.math.abs
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.flow.transformLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.ActivityKind
import online.fambrella.core.BuildConfig
import online.fambrella.core.Delivery
import online.fambrella.core.DeviceConfig
import online.fambrella.core.DeviceHttp
import online.fambrella.core.DeviceInfo
import online.fambrella.core.DeviceSession
import online.fambrella.core.Envelope
import online.fambrella.core.EnvelopeHandler
import online.fambrella.core.FbChannel
import online.fambrella.core.FbCoreApi
import online.fambrella.core.HttpResult
import online.fambrella.core.LinkReason
import online.fambrella.core.LinkState
import online.fambrella.core.LiveRequest
import online.fambrella.core.NetworkKind
import online.fambrella.core.OutboundQueue
import online.fambrella.core.OwnSos
import online.fambrella.core.Ports
import online.fambrella.core.Priority
import online.fambrella.core.R
import online.fambrella.core.ReceiptState
import online.fambrella.core.ServiceHost
import online.fambrella.core.SosKind
import online.fambrella.core.WithoutPerson
import online.fambrella.core.internal.account.ConfigKeeper
import online.fambrella.core.internal.account.Receipts
import online.fambrella.core.internal.account.Vitals
import online.fambrella.core.internal.app.Openings
import online.fambrella.core.internal.app.ownPath
import online.fambrella.core.internal.app.pageOf
import online.fambrella.core.internal.guard.GuardsImpl
import online.fambrella.core.internal.inbox.Inbox
import online.fambrella.core.internal.inbox.InboxRules
import online.fambrella.core.internal.link.KeepaliveTuner
import online.fambrella.core.internal.link.LinkClient
import online.fambrella.core.internal.link.LinkMachine
import online.fambrella.core.internal.net.Http
import online.fambrella.core.internal.net.Networks
import online.fambrella.core.internal.net.Transport
import online.fambrella.core.internal.notify.Buttons
import online.fambrella.core.internal.notify.Channels
import online.fambrella.core.internal.notify.FacesImpl
import online.fambrella.core.internal.notify.FbButtonReceiver
import online.fambrella.core.internal.notify.LockScreen
import online.fambrella.core.internal.notify.NotifierImpl
import online.fambrella.core.internal.notify.Press
import online.fambrella.core.internal.notify.ServiceNotice
import online.fambrella.core.internal.queue.OutCall
import online.fambrella.core.internal.queue.Outbox
import online.fambrella.core.internal.queue.sosIdOfHelp
import online.fambrella.core.internal.remind.RemindersImpl
import online.fambrella.core.internal.service.Alarms
import online.fambrella.core.internal.service.SecondNet
import online.fambrella.core.internal.service.ServiceHostImpl
import online.fambrella.core.internal.store.CoreDb
import online.fambrella.core.internal.store.Diary
import online.fambrella.core.internal.store.DiaryEntry
import online.fambrella.core.internal.store.Notes
import online.fambrella.core.internal.store.Prefs
import online.fambrella.core.internal.store.SealedFiles
import online.fambrella.core.internal.store.Vault
import online.fambrella.core.long
import online.fambrella.core.obj
import online.fambrella.core.objects
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import online.fambrella.core.toIso
import online.fambrella.core.toJson

/**
 * The object behind [FbCoreApi]. It builds the parts, connects them and decides what follows when Android, the server
 * or the person does something. The work itself is done by the parts, which do not know each other.
 */
internal class CoreImpl(private val app: Context) : FbCoreApi {
    // ================================================================== basics

    override val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default + CoroutineExceptionHandler { _, e -> failed(e) })

    /**
     * For what an emergency needs: taking in what the server sends, and sending. As many threads as the phone has
     * processors serve everything else, and calls to Android or a plugin may hold every one of them for a while.
     */
    private val vital = CoroutineScope(scope.coroutineContext + Dispatchers.IO.limitedParallelism(8))
    private val elapsed: () -> Long = SystemClock::elapsedRealtime
    private val phone = PhoneState(app)
    private val screens = Screens(app)
    private val locks = WakeLocks(app, elapsed) { work -> scope.launch(Dispatchers.IO) { work() } }
    private val alarms = Alarms(app, ::isWanted) { openings.intent("/today", null) }
    private val secondNet = SecondNet(app)
    private val clock = ServerClock(System::currentTimeMillis, elapsed, phone::bootCount, phone::automaticTime)

    /** Everything on disk happens one after the other, away from the main thread. */
    private val disk = Dispatchers.IO.limitedParallelism(1)
    override val storage = SealedFiles(app.createDeviceProtectedStorageContext(), disk) { diary.note("storage", it) }
    private val prefs = Prefs(storage.context)
    private val db = CoreDb(storage.context, storage.databaseFile, storage, disk)
    private val diary: Diary = Diary(db, clock::now) { if (BuildConfig.DEBUG) Log.i("fb_core", "${it.event}: ${it.detail}") }

    private val ready = CompletableDeferred<Unit>()
    private val _session = MutableStateFlow<DeviceSession?>(null)
    private val _paused = MutableStateFlow(false)
    private val _looksPaused = MutableStateFlow(false)
    private val _leaving = MutableStateFlow(false)
    private val _revoked = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    /** Only one sign-in or sign-out at a time. */
    private val signing = Mutex()
    private val checking = Mutex()
    private val clearing = CopyOnWriteArrayList<suspend () -> Unit>()
    private val preparing = CopyOnWriteArrayList<suspend () -> Unit>()

    override val session: StateFlow<DeviceSession?> = _session.asStateFlow()
    override val paused: StateFlow<Boolean> = _paused.asStateFlow()
    override val looksPaused: StateFlow<Boolean> = _looksPaused.asStateFlow()
    override val leaving: StateFlow<Boolean> = _leaving.asStateFlow()

    /** The server has signed this phone out. */
    val revoked: SharedFlow<Unit> = _revoked.asSharedFlow()

    override suspend fun awaitReady() = ready.await()

    override fun now(): Instant = Instant.ofEpochMilli(clock.now())

    private val _clockAhead = MutableStateFlow(0L)

    /** [ServerClock.ahead], so that a page of the app counts down to the same moment at which a reminder rings here. */
    val clockAhead: StateFlow<Long> = _clockAhead.asStateFlow()

    /** Two clocks never run quite alike, so the app hears only of what somebody could notice. */
    fun compareClocks() {
        if (clock.measure()) keepClock()
        val ahead = clock.ahead()
        if (abs(ahead - _clockAhead.value) >= CLOCK_SEEN_MS) _clockAhead.value = ahead
    }

    private fun keepClock() {
        prefs.clock = clock.known?.run { listOf(serverMs, wallMs, elapsedMs, bootId.toLong()) }
    }

    private fun failed(e: Throwable) {
        diary.note("error", e.javaClass.simpleName)
        if (BuildConfig.DEBUG) Log.w("fb_core", e)
    }

    /** Runs [block]. What goes wrong in it costs this one thing only. */
    private suspend inline fun step(block: () -> Unit) {
        guarded(::failed, block)
    }

    /** Starts work that sleep must not interrupt. */
    private fun awake(block: suspend () -> Unit) {
        val held = locks.take()
        scope.launch {
            try {
                block()
            } finally {
                held.release()
            }
        }
    }

    // ================================================================== the server

    private val web: Http = Http { _session.value }

    private val line: LinkClient = LinkClient(
        { web.client }, scope, { _session.value }, elapsed, System::currentTimeMillis, ::now, locks,
        object : LinkClient.Host, Notes by diary {
            override fun hello(): JsonObject = buildJsonObject {
                put("configVersion", version())
                put("timezone", ZoneId.systemDefault().id)
                put("battery", phone.battery().toJson())
                put("protection", protection())
            }

            override fun onWelcome(serverTime: Instant?, configVersion: Long?, live: JsonObject?) {
                serverTime?.let(::onServerTime)
                keeper.hint(configVersion)
                keeper.setLive(LiveRequest.parse(live))
                outbox.retryNow()
                alive()
                awake { vitals.ifDue() }
            }

            override fun onEnvelope(envelope: JsonObject) = inbox.receive(listOf(envelope))

            override fun onPing() {
                alive()
                // With the next ping it would be too late, and then an alarm would have to wake the phone.
                val tolerance = (line.keepaliveSec ?: 0) * 1000L
                awake {
                    // Without the right to exact alarms a reminder is aimed at anew with every look.
                    if (!alarms.canBeExact()) reminders.look()
                    outbox.look()
                    keeper.catchUp()
                    // Comes last, because it may have to wait for older news.
                    vitals.ifDue(tolerance)
                }
            }

            override fun onHeard(at: Instant) {
                prefs.heardAt = at.toEpochMilli()
            }

            // Also tells whether an envelope was missed.
            override fun onDoubt() = awake { transport.get("/device/envelopes") }

            override fun onRefused() = awake { checkSession() }

            override fun setAlarm(at: Long?) = if (at == null) alarms.cancel(Alarms.Slot.Link) else alarms.set(Alarms.Slot.Link, at)

            override fun onLearned(learned: Map<NetworkKind, KeepaliveTuner.Learned>) {
                prefs.keepalive = KeepaliveTuner.write(learned)
            }
        },
    )

    private val transport: Transport = Transport(line, web::call, { _session.value?.deviceToken }, ::onAnswer)

    private val networks: Networks = Networks(app) { net ->
        phone.network.value = net?.kind
        line.setNetwork(net)
        scope.launch(Dispatchers.IO) {
            // They belong to the network before.
            web.dropConnections()
            if (net != null) outbox.retryNow()
        }
    }

    override val http: DeviceHttp get() = transport
    override val link: StateFlow<LinkState> get() = line.state

    /** Whatever a server answer contains beside the answer itself. */
    private fun onAnswer(path: String, result: HttpResult) {
        if (result is HttpResult.Refused && result.code == 401 && result.error != null) awake { checkSession() }
        // This alone switches nothing off: what is over and what still runs stands in the configuration.
        if (result is HttpResult.Refused && result.error == NO_LICENCE && config.value?.off == false) keeper.renew()
        val body = result.json ?: return
        when (path) {
            "/device/heartbeat", "/device/locations" -> {
                keeper.hint(body.long("configVersion"))
                if ("live" in body) keeper.setLive(LiveRequest.parse(body.obj("live")))
                inbox.receive(body.objects("envelopes"))
            }
            "/device/envelopes" -> inbox.receive(body.objects("items"))
        }
    }

    private fun onServerTime(at: Instant) {
        val moved = clock.set(at)
        keepClock()
        compareClocks()
        if (abs(moved) < CLOCK_MOVED_MS) return
        diary.note("clock", "moved by ${moved / 1000} s")
        awake {
            reminders.look()
            outbox.look()
        }
    }

    // ================================================================== configuration

    private val keeper: ConfigKeeper = ConfigKeeper(
        storage, scope, ::now, { transport.get("/device/config") },
        object : ConfigKeeper.Host, Notes by diary {
            override suspend fun onNew(config: DeviceConfig, left: Set<String>) {
                if (left.isNotEmpty()) scope.launch { notifier.removeFamilies(left) }
                reminders.update(config.reminders)
                if (prefs.closed == !config.alarms) return
                prefs.closed = !config.alarms
                diary.note("licence", if (config.alarms) "alarms are open" else "closed")
                // Not here: whoever fetches the configuration may be the one who signs in or out.
                scope.launch { signing.withLock { followPause() } }
            }
        },
    )

    override val config: StateFlow<DeviceConfig?> get() = keeper.config
    override val live: StateFlow<LiveRequest?> get() = keeper.live

    override suspend fun fetchConfig(): DeviceConfig? = keeper.fetch()

    private fun version() = config.value?.version?.let(::JsonPrimitive) ?: JsonNull

    // ================================================================== calls that must arrive

    private val outbox: Outbox = Outbox(
        db, vital, clock::now, elapsed,
        // While the protection is stopped only what the person does themselves goes out, and all of that is urgent.
        { phone.network.value != null && !_paused.value }, ::send,
        object : Outbox.Listener {
            override fun onWaiting(nextAt: Long?, urgent: Boolean, trouble: Boolean) = keepTrying(nextAt.takeIf { urgent }, trouble)
            override fun onStoreError(e: Throwable) = failed(e)
        },
    )

    override val queue: OutboundQueue get() = outbox

    private suspend fun send(call: OutCall): HttpResult =
        if (call.urgent) locks.awake { transport.call(call.path, call.body, urgent = true) }
        else transport.call(call.path, call.body)

    // Only used by the one coroutine of the outbox.
    private var tryingLock: WakeLocks.Held? = null
    private var tryingAlarm: Long? = null
    private var helpIsComing = false

    /** Something urgent waits until [nextAt]: the phone must not sleep through that. */
    private fun keepTrying(next: Long?, trouble: Boolean) {
        val nextAt = next.takeIf { !_paused.value }
        val wait = nextAt?.let { (it - elapsed()).coerceAtLeast(0) }
        val before = tryingLock
        tryingLock = if (wait != null && wait <= STAY_AWAKE_MS) locks.take(wait + 1_000) else null
        before?.release()
        val alarm = nextAt?.takeIf { wait!! > STAY_AWAKE_MS }
        if (alarm != tryingAlarm) {
            if (alarm == null) alarms.cancel(Alarms.Slot.Queue) else alarms.set(Alarms.Slot.Queue, alarm)
            tryingAlarm = alarm
        }
        if (trouble && !helpIsComing) secondNet.onceOnline()
        helpIsComing = trouble
    }

    override suspend fun act(token: String, input: String?, wait: Duration, id: String?): Delivery {
        // Whoever asks may be gone in a moment, for example a screen that closes itself.
        val end = scope.async { press(token, input, wait, id, tag = null) }
        return withTimeoutOrNull(wait.toMillis()) { end.await() } ?: Delivery.Waiting
    }

    /**
     * Sends a button press. [tag] is the notification the button belongs to: it learns about the end, also after a
     * restart. Null when an SOS was started instead.
     */
    private suspend fun press(token: String, input: String?, wait: Duration, button: String?, tag: String?): Delivery? {
        ready.await()
        // It would wait for whoever signs in here next.
        if (!prefs.signedIn) return SIGNED_OUT
        // "Taken" on the widget or the watch. Without internet no new plan would stop the reminder, and whoever is asked
        // once more may take it twice.
        config.value?.summary?.nextDose?.endedBy(token, now())?.let(reminders::done)
        val help = button == HELP_BUTTON
        if (help && sosIdOfHelp(token) in prefs.helped) return helpAgain()
        val key = "${if (help) HELP + sosIdOfHelp(token) else ACTION + Press.keyOf(token)}|${tag.orEmpty()}"
        val limit = if (help) (config.value?.sos?.serverTimeoutMs ?: HELP_MS).toLong() else wait.toMillis()
        val at = now()
        val body = buildJsonObject {
            put("token", token)
            put("at", at.toIso())
            if (!input.isNullOrEmpty()) put("input", input)
        }
        val end = coroutineScope {
            // Listens before it asks, so that the end cannot slip through.
            val end = async(start = CoroutineStart.UNDISPATCHED) { outbox.results.first { it.key == key }.delivery }
            // Whoever presses twice wants it once.
            if (!outbox.isPending(key)) {
                // A call for help is worthless later: by then the SOS is on its way, and it may be over already. A
                // medicine taken on Friday still counts on Monday.
                val until = if (help) at.plusMillis(limit) else at.plus(PRESS_LIFE)
                outbox.enqueue("/device/actions", body, key, expiresAt = until, urgent = true)
            }
            (withTimeoutOrNull(limit) { end.await() } ?: Delivery.Waiting).also { end.cancel() }
        }
        return if (help && end !is Delivery.Delivered && callEverybody(key)) null else end
    }

    /** "I need help" has not got through: an SOS tries every way there is. False when this app has none. */
    private suspend fun callEverybody(key: String): Boolean {
        val id = key.removePrefix(HELP).substringBefore('|')
        val alert = alertPort() ?: return false
        val first = synchronized(prefs) { (id !in prefs.helped).also { if (it) prefs.helped += id } }
        if (first) {
            diary.note("help", "becomes an SOS")
            alert.startSos(SosKind.Sos, id = id)
        }
        return true
    }

    /**
     * The same button once more, although it has become an SOS before. The server would take it for the emergency it
     * knows already, so when that one is over, this is a new one.
     */
    private suspend fun helpAgain(): Delivery? {
        val alert = alertPort() ?: return Delivery.Expired
        if (alert.sos.value == null) {
            diary.note("help", "again")
            alert.startSos(SosKind.Sos)
        }
        return null
    }

    private suspend fun alertPort() = withTimeoutOrNull(PLUGIN_MS) { ports.alerts.filterNotNull().first() }

    override suspend fun sendOk(wait: Duration): Delivery {
        ready.await()
        if (!prefs.signedIn) return SIGNED_OUT
        val at = now()
        reportActivity(ActivityKind.Answer, at)
        val body = buildJsonObject { put("at", at.toIso()) }
        return outbox.enqueue("/device/ok", body, key = "ok", urgent = true, replace = true).await(wait)
    }

    // ================================================================== signs of life

    private val vitals: Vitals = Vitals(
        scope, elapsed, locks, outbox,
        object : Vitals.Host, Notes by diary {
            override fun config(): DeviceConfig? = keeper.config.value

            override suspend fun prepare() {
                for (block in preparing) step { block() }
            }

            override fun facts(): JsonObject {
                // Somebody may have changed something in the settings of Android.
                guards.look()
                return buildJsonObject {
                    put("at", now().toIso())
                    put("timezone", ZoneId.systemDefault().id)
                    put("battery", phone.battery().toJson())
                    put("lastActivityAt", lastActivity()?.let(Instant::ofEpochMilli).toJson())
                    put("ringer", phone.ringer().id)
                    put("protection", protection())
                    put("configVersion", version())
                }
            }

            override suspend fun send(facts: JsonObject): HttpResult = transport.post("/device/heartbeat", facts)

            override fun onSent() {
                if (active) plan()
            }

            override fun remember(at: Instant): Boolean {
                val ms = at.toEpochMilli()
                val known = lastActivity() ?: 0
                return (ms > known || known > clock.now()).also { if (it) prefs.activityAt = ms }
            }

            /**
             * A time that is still to come was written down while the clock was wrong. It is forgotten: every sign of life
             * would say that somebody has just been there, and no finger would count until then.
             */
            private fun lastActivity(): Long? {
                if (prefs.activityAt > clock.now() + ACTIVITY_AHEAD_MS) prefs.activityAt = 0
                return prefs.activityAt.takeIf { it > 0 }
            }
        },
    )

    private fun protection() = buildJsonObject { for ((guard, state) in guards.states.value) put(guard.id, state.id) }

    override fun reportActivity(kind: ActivityKind, at: Instant) {
        if (active) vitals.onActivity(kind, at)
    }

    override fun signOfLife(why: String) {
        if (active) vitals.now(why)
    }

    override fun beforeSignOfLife(block: suspend () -> Unit) {
        preparing += block
    }

    /** The app wants to be sure that everything is up to date. */
    suspend fun syncNow() {
        ready.await()
        if (active) {
            vitals.sendNow()
            keeper.arrive()
        } else if (_paused.value) {
            // Nobody tells this phone what has changed.
            keeper.fetch()
        }
    }

    /** The newest lines of the diary first, and before them how long the phone was kept awake lately. */
    suspend fun readDiary(): List<DiaryEntry> = listOf(DiaryEntry(clock.now(), "awake", locks.time.text())) + diary.read()

    /** The process runs. Whoever finds a hole here after a restart knows that somebody has ended the app. */
    private fun alive() {
        val now = elapsed()
        val boot = phone.bootCount()
        if (prefs.aliveBoot == boot && now - prefs.aliveAt < ALIVE_MS) return
        prefs.aliveAt = now
        prefs.aliveBoot = boot
    }

    private fun lookForHoles() {
        // While the protection is stopped nobody writes down that the app is alive.
        if (!prefs.signedIn || standsStill || prefs.aliveBoot != phone.bootCount()) return
        val hole = elapsed() - prefs.aliveAt
        if (hole < HOLE_MS) return
        prefs.endedAt = System.currentTimeMillis()
        diary.note("gap", "${hole / 60_000} min")
    }

    // ================================================================== envelopes

    private val receipts: Receipts = Receipts(vital, outbox, ::now, { _paused.value }) { line.confirm(it, ReceiptState.Delivered.id) }

    private val inbox: Inbox = Inbox(
        db, vital, locks, clock::now,
        object : Inbox.Host, Notes by diary {
            override fun confirm(ids: List<String>) = receipts.confirm(ids)
            override fun report(id: String, state: ReceiptState) = receipts.report(id, state)
            override suspend fun handleOwn(envelope: Envelope): Boolean = this@CoreImpl.handleOwn(envelope)
            override suspend fun show(envelope: Envelope): ReceiptState = this@CoreImpl.show(envelope)
        },
        ordinary = Dispatchers.Default,
    )

    override val envelopes: SharedFlow<Envelope> get() = inbox.envelopes

    override fun handle(types: Set<String>, handler: EnvelopeHandler) = inbox.handle(types, handler)

    override fun handleCritical(handler: EnvelopeHandler) {
        inbox.critical = handler
    }

    override fun receipt(envelopeId: String, state: ReceiptState) {
        inbox.onReceipt(envelopeId, state)
        receipts.report(envelopeId, state)
    }

    /** The page of the app the person is looking at. */
    @Volatile
    private var openPage: String? = null

    /** The app shows another page now. Null when there is none. */
    fun setOpenLink(link: String?) {
        val page = pageOf(link)
        openPage = page
        if (page != null) scope.launch { notifier.removePage(page) }
    }

    /** True when the person sees it on the screen already, for example a message in the open conversation. */
    private fun isOpen(envelope: Envelope): Boolean {
        val page = openPage ?: return false
        return appVisible.value && InboxRules.isNews(envelope) && pageOf(envelope.notify?.link) == page
    }

    /** Shows an envelope that no plugin has taken over. */
    private suspend fun show(envelope: Envelope): ReceiptState {
        if (envelope.type in ends) notifier.removeAbout(InboxRules.subject(envelope))
        if (envelope.notify == null || isOpen(envelope)) return ReceiptState.Shown
        val state = when {
            !notifier.show(envelope) -> ReceiptState.Failed
            !InboxRules.hasToRing(envelope) -> ReceiptState.Shown
            // Whoever is said to be reached is not looked for any further. So this has to be heard, not only posted.
            phone.alarmAudible() && phone.alarmSounds() -> ReceiptState.Ringing
            else -> ReceiptState.Failed
        }
        inbox.onReceipt(envelope.id, state)
        return state
    }

    /** The types that concern the core alone. True when nothing is left to do. */
    private suspend fun handleOwn(envelope: Envelope): Boolean {
        when (envelope.type) {
            "config.changed" -> keeper.hint(envelope.data.long("version"))
            "live.start" -> keeper.setLive(LiveRequest.parse(envelope.data))
            "live.end" -> keeper.setLive(null)
            "cancel" -> envelope.data.text("tag")?.let { notifier.cancel(it, first = envelope.priority == Priority.Critical) }
            else -> return false
        }
        return envelope.notify == null
    }

    // ================================================================== notifications

    private val channels = Channels(app, prefs)
    val openings = Openings(app)

    override val faces: FacesImpl =
        FacesImpl(storage.context, { web.client }, scope) { _session.value }

    override val notifier: NotifierImpl = NotifierImpl(
        app, scope, channels, faces,
        object : NotifierImpl.Host {
            override fun texts(): Context = this@CoreImpl.texts()
            override fun quiet(): Boolean = ports.alert?.quiet?.value == true
            override fun canRing(): Boolean = !quiet() && phone.alarmAudible()
            override fun rings(): Boolean = phone.alarmSounds()
            override fun onHeardLate(envelopeId: String) {
                diary.note("heard late")
                receipt(envelopeId, ReceiptState.Ringing)
            }
            override fun onPhone(at: Instant): Long = System.currentTimeMillis() - (clock.now() - at.toEpochMilli())
            override fun open(link: String, tag: String?): PendingIntent = openings.intent(link, tag)
            override fun onCancelled(tag: String) {
                scope.launch { reminders.answered(tag) }
            }
        },
    )

    private val buttons: Buttons = Buttons(
        notifier,
        object : Buttons.Host {
            override fun texts(): Context = this@CoreImpl.texts()
            override suspend fun act(token: String, input: String?, button: String, tag: String): Delivery? =
                press(token, input, BUTTON_WAIT, button, tag)
            override fun onAnswered(envelope: Envelope) = receipts.report(envelope.id, ReceiptState.Answered)
            override suspend fun later(envelope: Envelope, minutes: Int) = reminders.later(envelope, minutes)
            override suspend fun stopReminding(tag: String) = reminders.answered(tag)
        },
    )

    private val lockScreen = LockScreen(prefs)
    private val notice: ServiceNotice =
        ServiceNotice(app, scope, notifier, channels, ::texts, { openings.intent(it, null) }, prefs, lockScreen, isStopped = ::looksStill)

    override fun openIntent(link: String): PendingIntent = openings.intent(link, null)

    /** A link was opened with a screen of ours. */
    fun onOpen(from: Activity, link: String?, tag: String?) {
        // Looking at something is no answer: a medicine that was not taken goes on reminding.
        tag?.let { scope.launch { notifier.remove(it) } }
        ownPath(link)?.let(openings::opened)
        openings.show(from)
    }

    /** A button in a notification was pressed. */
    fun onPress(press: Press, pending: PendingResult?) = during(pending) {
        ready.await()
        reportActivity(ActivityKind.Answer, now())
        buttons.onPress(press)
    }

    /** One of our own messages, not from the server. When it is [quiet] it only lies there. */
    private fun tell(tag: String, title: Int, text: Int, quiet: Boolean = false, button: Pair<Int, PendingIntent>? = null) {
        val t = texts()
        val body = t.getString(text)
        val builder = notifier.builder(FbChannel.Safety).setContentTitle(t.getString(title)).setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body)).setSilent(quiet).setLocalOnly(quiet)
            .setContentIntent(openings.intent("/home", tag)).setAutoCancel(true)
        button?.let { (label, intent) -> builder.addAction(0, t.getString(label), intent) }
        notifier.post(tag, builder.build())
    }

    // ================================================================== reminders

    override val reminders: RemindersImpl = RemindersImpl(
        db, storage, scope, ::now,
        object : RemindersImpl.Host, Notes by diary {
            override fun setAlarm(at: Instant?) =
                if (at == null) alarms.cancel(Alarms.Slot.Reminder) else alarms.set(Alarms.Slot.Reminder, clock.toElapsed(at))

            override fun ring(envelope: Envelope) = inbox.receiveLocal(envelope)
            override suspend fun lay(envelope: Envelope) = notifier.lay(envelope)
            override suspend fun reword(envelope: Envelope) = notifier.reword(envelope)
            override suspend fun remove(tag: String) = notifier.remove(tag)
        },
    )

    // ================================================================== the phone

    override val guards: GuardsImpl = GuardsImpl(app, prefs, alarms, channels, phone::inTotalSilence, { screens.current }) {
        signOfLife("protection")
        serviceHost.retryWorkers()
        // Which kind of alarm is the most punctual one depends on what Android allows.
        scope.launch {
            ready.await()
            reminders.look()
        }
    }
    override val device: DeviceInfo get() = phone
    override val ports = Ports()
    override val appVisible: StateFlow<Boolean> get() = screens.visible

    val serviceHost: ServiceHostImpl = ServiceHostImpl(
        app, scope, elapsed,
        object : ServiceHostImpl.Host, Notes by diary {
            override fun wanted(): Boolean = isWanted
            override fun mayUse(types: Int): Boolean =
                types and ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION == 0 || guards.mayLocate(appVisible.value)
            override fun notification(): Notification {
                // A plugin may start the service for a silent SOS before the SOS itself is known here.
                if (!serviceHost.running.value && lockScreen.onService(isQuiet, known = prefs.interrupted)) keepNow()
                return notice.build()
            }
            override fun onRefused(reason: String) = withoutService()
            override fun onRunning() {
                scope.launch { notifier.remove(STOPPED) }
            }
            override fun onGone(inMs: Long) = alarms.set(Alarms.Slot.Restart, elapsed() + inMs)
        },
    )

    override val service: ServiceHost get() = serviceHost

    /** Android does not let the service run. Fetches what waits as long as it can, and says so. */
    private fun withoutService() {
        awake {
            ready.await()
            if (active && !link.value.connected) transport.get("/device/envelopes")
        }
        scope.launch {
            ready.await()
            delay(SETTLE_MS)
            val told = System.currentTimeMillis() - prefs.stoppedToldAt < TELL_AGAIN_MS
            // On a phone that looks stopped it would tell of a silent SOS.
            if (serviceHost.running.value || appVisible.value || told || !active || _looksPaused.value) return@launch
            prefs.stoppedToldAt = System.currentTimeMillis()
            tell(STOPPED, R.string.fb_core_stopped, R.string.fb_core_stopped_text)
        }
    }

    // ================================================================== language

    @Volatile
    private var cachedTexts: Pair<String, Context>? = null

    override fun localized(context: Context): Context {
        val lang = prefs.lang ?: return context
        val changed = Configuration(context.resources.configuration)
        // Western digits in Arabic too, as everywhere in the app.
        changed.setLocale(Locale.forLanguageTag(if (lang == "ar") "ar-u-nu-latn" else lang))
        return context.createConfigurationContext(changed)
    }

    private fun texts(): Context {
        val lang = prefs.lang ?: return app
        cachedTexts?.let { (known, context) -> if (known == lang) return context }
        return localized(app).also { cachedTexts = lang to it }
    }

    /** The person has chosen another language. */
    suspend fun setLanguage(lang: String) = signing.withLock {
        ready.await()
        if (prefs.lang == lang) return@withLock
        prefs.lang = lang
        _session.value?.let { keep(it.copy(lang = lang)) }
        channels.create(texts())
        notice.refresh(serviceHost.running.value)
        // The texts of the reminders come from the server.
        scope.launch { keeper.fetch() }
        Unit
    }

    // ================================================================== signing in and out

    /** The app hands over the session: after signing in and at every start. */
    suspend fun configure(session: DeviceSession) {
        ready.await()
        startAgain("app")
        signing.withLock {
            prefs.signedOutElsewhere = false
            val before = _session.value
            if (before != session) {
                if (before != null && before.deviceId != session.deviceId) wipe()
                prefs.lang = session.lang
                keep(session)
                prefs.signedIn = true
                prefs.unwanted = false
                channels.create(texts())
                guards.refresh()
                diary.note("signed in")
                if (before?.copy(lang = session.lang) != session) line.restart()
            }
            if (_leaving.value) {
                prefs.leaving = false
                _leaving.value = false
                _looksPaused.value = looksStill()
                scope.launch { keeper.fetch() }
            }
        }
        run("sign-in")
    }

    /**
     * The person signs out. Nothing of them stays on this phone, unless they are calling for help with it: whoever
     * holds the phone must not be able to silence that, and the person has to be able to say that all is well. Then
     * the family is forgotten now and the rest when it is over, see [letGo].
     */
    suspend fun clear() {
        ready.await()
        signing.withLock {
            if (_leaving.value) return
            if (_session.value == null || prefs.unwanted || ports.alert?.sos?.value == null) return wipe()
            diary.note("signed out", "after the SOS")
            prefs.overAt = 0
            prefs.leaving = true
            prefs.paused = false
            _leaving.value = true
            _looksPaused.value = false
            step { keeper.forgetFamily() }
            step { notifier.removeOthers() }
            step { faces.clear() }
        }
    }

    /**
     * The person has signed out during an SOS that is over now. The server says good-bye a minute after it has heard
     * of the end, see [signedOut]. This is for the case that it never does, for example without internet.
     */
    private suspend fun letGo() {
        val at = prefs.overAt
        if (!_leaving.value || at == 0L) return
        val since = System.currentTimeMillis() - at
        if (since < (if (link.value.connected) LET_GO_MS else LET_GO_OFFLINE_MS)) return
        signing.withLock { if (_leaving.value) wipe() }
    }

    override suspend fun pause() {
        ready.await()
        signing.withLock {
            if (_session.value == null || prefs.paused) return
            diary.note("paused")
            tellPaused(true).await(PAUSE_WAIT)
            prefs.paused = true
            followPause()
        }
    }

    override fun resume() {
        scope.launch {
            ready.await()
            startAgain("resume")
            signing.withLock {
                if (_session.value == null || !prefs.paused) return@withLock
                diary.note("resumed")
                prefs.paused = false
                // Whoever starts it expects to see it again, also during a silent SOS.
                lockScreen.onPerson(silentSos = false)
                tellPaused(false)
                followPause()
            }
        }
    }

    private val standsStill: Boolean get() = prefs.standsStill

    /** Whoever has signed out sees nothing of a stopped protection. */
    private fun looksStill(): Boolean = prefs.looksStill && !prefs.leaving

    /** Whether the protection has to run. Right from the first moment of the process, also before the session was read. */
    private val isWanted: Boolean get() = prefs.signedIn && !standsStill

    /** True while a silent SOS runs here. */
    private val isQuiet: Boolean get() = ports.alert?.quiet?.value == true

    /** Stops or starts everything, whatever [standsStill] says now. */
    private fun followPause() {
        val still = standsStill
        val isNew = _paused.value != still
        _paused.value = still
        _looksPaused.value = looksStill()
        if (!isNew) return
        if (still) {
            standStill(LinkReason.Paused)
            secondNet.daily()
        } else {
            lockScreen.onPerson(isQuiet)
            run("pause is over")
        }
    }

    /**
     * An SOS interrupts a pause, because whoever calls for help wants to be found. It does not end it, and the server
     * is not told: nobody must see this person reappear when a silent SOS is over. [silent] is null when none runs.
     */
    private suspend fun onSos(silent: Boolean?) {
        ready.await()
        val runs = silent != null
        if (silent != null && !(silent && prefs.interrupted)) lockScreen.onSos(silent, wasThere = !standsStill && serviceHost.running.value)
        // Whoever calls for help with this phone relies on it again, but only what may be seen can say so.
        if (silent == false) startAgain("SOS") else if (!runs && prefs.unwanted) return signedOut()
        if (_leaving.value) prefs.overAt = if (runs) 0 else prefs.overAt.takeIf { it > 0 } ?: System.currentTimeMillis()
        if (prefs.interrupted == runs && prefs.secretly == (silent == true)) return
        // Before the lock, because the person may be stopping the protection in this very moment.
        prefs.onSos(silent)
        keepNow()
        signing.withLock {
            if (prefs.paused) diary.note(if (runs) "pause interrupted" else "pause goes on")
            followPause()
        }
    }

    /**
     * During an SOS somebody may end the app at any moment. The next process has to know then what this one knew. Nothing
     * waits for it: on a busy phone the disk may take a second.
     */
    private fun keepNow() {
        scope.launch(Dispatchers.IO) { step { prefs.keep() } }
    }

    /**
     * Looks how the last process ended. When the person has ended the app in Android's list of active apps, nothing
     * starts again behind their back: it is like a pause that nobody has told the server about. A restart of the phone
     * and an update begin anew, as with every other app.
     */
    private fun lookAtTheEnd() {
        if (prefs.generation != phone.generation()) prefs.ended = false
        val at = phone.stoppedInListAt()?.takeIf { it > prefs.endSeen } ?: return
        prefs.endSeen = at
        prefs.onEndedInList(prefs.signedIn)
    }

    /** Nothing goes on, but what waits is fetched once, and the person is asked whether they meant this. */
    private suspend fun askToStartAgain() {
        signing.withLock {
            // An SOS may have begun meanwhile, and then everything has to run.
            if (!prefs.ended || !standsStill) return
            standStill(LinkReason.Paused)
        }
        awake { transport.get("/device/envelopes") }
        scope.launch {
            // The app may be on its way to the screen. Then the answer is clear.
            delay(SETTLE_MS)
            if (!prefs.ended) return@launch
            tell(
                ENDED, R.string.fb_core_ended, R.string.fb_core_service_offline_text, quiet = true,
                R.string.fb_core_ended_start to FbButtonReceiver.startAgain(app),
            )
        }
    }

    /** The button of that question. */
    fun onStartAgain(pending: PendingResult?) = during(pending) {
        ready.await()
        startAgain("button")
    }

    /** The person wants the protection back after having ended the app in Android's list. */
    private suspend fun startAgain(why: String) {
        if (!prefs.ended) return
        prefs.ended = false
        lockScreen.onPerson(silentSos = false)
        notifier.remove(ENDED)
        diary.note("started again", why)
        signing.withLock { followPause() }
    }

    private fun tellPaused(on: Boolean): OutboundQueue.Ticket {
        val body = buildJsonObject {
            put("at", now().toIso())
            put("paused", on)
        }
        return outbox.enqueue("/device/pause", body, key = "pause", urgent = true, replace = true)
    }

    /** Ends everything that runs. The reminders go on, and what the person has pressed is still sent. */
    private fun standStill(why: LinkReason) {
        line.setWanted(false, why)
        serviceHost.stop()
        alarms.stop()
    }

    /** Somebody is signed in and has not stopped the protection. */
    private val active: Boolean get() = _session.value != null && !_paused.value

    override fun onClear(block: suspend () -> Unit) {
        clearing += block
    }

    private suspend fun keep(session: DeviceSession) {
        val bytes = buildJsonObject {
            put("apiBase", session.apiBase)
            put("deviceId", session.deviceId)
            put("deviceToken", session.deviceToken)
            put("lang", session.lang)
        }.toString().toByteArray()
        try {
            storage.write(SESSION, bytes)
        } catch (e: Vault.Lost) {
            // What was sealed with the lost key cannot be read by anybody any more.
            diary.note("storage", "starting over: ${e.cause?.javaClass?.simpleName}")
            db.wipe()
            storage.wipe()
            storage.write(SESSION, bytes)
        }
        _session.value = session
    }

    private suspend fun readSession(): DeviceSession? {
        val json = storage.read(SESSION)?.let { parseJsonObject(String(it)) } ?: return null
        return DeviceSession(
            apiBase = json.text("apiBase") ?: return null,
            deviceId = json.text("deviceId") ?: return null,
            deviceToken = json.text("deviceToken") ?: return null,
            lang = json.text("lang") ?: return null,
        )
    }

    /** The session is there but cannot be read, for example because the Keystore of the phone hangs. */
    private suspend fun rescueSession() {
        for (pause in RESCUE_PAUSES_MS) {
            delay(pause)
            if (_session.value != null || !prefs.signedIn) return
            val found = readSession() ?: continue
            signing.withLock { if (_session.value == null) _session.value = found }
            diary.note("session", "readable again")
            return run("rescued")
        }
        diary.note("session", "lost")
        signedOut()
    }

    /** The server has refused this phone. Once may be its own mistake; when it stays with it, that is final. */
    private suspend fun checkSession() {
        if (prefs.unwanted || !checking.tryLock()) return
        try {
            val asked = _session.value ?: return
            for (pause in CHECK_PAUSES_MS) {
                delay(pause)
                val answer = web.call("/device/config", null)
                if (answer !is HttpResult.Refused || answer.code != 401 || answer.error == null) return
            }
            if (_session.value?.deviceToken == asked.deviceToken) signedOut()
        } finally {
            checking.unlock()
        }
    }

    /**
     * The server has let this phone go: it was signed out from elsewhere, or here before the end of an SOS. That
     * happens here and not in the app, because on a lost phone nobody opens it. An SOS that still runs goes on by SMS,
     * and the rest follows when it is over.
     */
    private suspend fun signedOut() {
        if (ports.alert?.sos?.value != null) {
            if (!prefs.unwanted) diary.note("refused", "after the SOS")
            prefs.unwanted = true
            return line.setWanted(false, LinkReason.SignedOut)
        }
        signing.withLock {
            if (_session.value == null) return
            // Whoever has signed out here knows it.
            if (_leaving.value) return wipe()
            val lang = prefs.lang
            wipe()
            prefs.lang = lang
            prefs.signedOutElsewhere = true
            diary.note("signed out", "from elsewhere")
            _revoked.tryEmit(Unit)
            tell(REVOKED, R.string.fb_core_revoked, R.string.fb_core_revoked_text, quiet = true)
        }
    }

    /** Whether the server has signed this phone out and nobody has signed in since. */
    suspend fun signedOutElsewhere(): Boolean {
        ready.await()
        return prefs.signedOutElsewhere
    }

    private suspend fun wipe() {
        // The plugins first, as long as there are credentials to say good-bye with.
        for (block in clearing) step { withTimeoutOrNull(CLEAR_MS) { block() } }
        prefs.clearPersonal()
        _session.value = null
        _paused.value = false
        _looksPaused.value = false
        _leaving.value = false
        standStill(LinkReason.SignedOut)
        secondNet.cancel()
        step { keeper.clear() }
        step { reminders.clear() }
        step { outbox.clear() }
        inbox.clear()
        vitals.clear()
        line.forget()
        notifier.removeAll()
        notice.forget()
        step { faces.clear() }
        step { db.wipe() }
        step { storage.wipe() }
    }

    // ================================================================== life

    /** Called once, right after the process has started. Returns at once. */
    fun start() {
        val main = Handler(Looper.getMainLooper())
        if (!phone.unlockedOnce) {
            if (Looper.myLooper() == main.looper) startNeighbours() else main.post(::startNeighbours)
        }
        // After everything Android does on the main thread at the start, which includes all plugins.
        main.post(inbox::onPluginsReady)
        phone.listen(::onHeard)
        scope.launch { begin() }
    }

    private suspend fun begin() {
        step { channels.create(texts()) }
        step { lookAtTheEnd() }
        // As early as possible: Android allows it only for a few seconds after an alarm or a restart.
        step { serviceHost.ensure("process") }
        prefs.clock?.let { (server, wall, elapsed, boot) -> clock.restore(ServerClock.Sync(server, wall, elapsed, boot.toInt())) }
        compareClocks()
        diary.start(scope)
        diary.note("process", listOfNotNull(BuildConfig.BUILD_TYPE, phone.lastExit()?.let { "before: $it" }).joinToString())
        step { lookForHoles() }
        _paused.value = standsStill
        _leaving.value = prefs.leaving
        _looksPaused.value = looksStill()
        step { _session.value = readSession() }
        step { keeper.load() }
        step { guards.refresh() }
        val generation = phone.generation()
        step { reminders.load(config.value?.reminders.orEmpty(), layAgain = prefs.generation != generation) }
        prefs.generation = generation
        watch()
        outbox.start()
        line.restore(KeepaliveTuner.read(prefs.keepalive), prefs.heardAt.takeIf { it > 0 }?.let(Instant::ofEpochMilli))
        if (_paused.value) line.setWanted(false, LinkReason.Paused)
        ready.complete(Unit)
        step { inbox.resume() }
        step { notifier.resume() }
        line.setAwake(phone.screenOn)
        if (!networks.start()) {
            phone.network.value = NetworkKind.Other
            line.setNetwork(LinkMachine.Net(0, NetworkKind.Other))
        }
        if (_session.value == null && prefs.signedIn) scope.launch { rescueSession() }
        run("start")
        if (_paused.value) {
            notice.hide()
            secondNet.daily()
        }
        if (prefs.ended) askToStartAgain()
    }

    /** Everything that goes on for as long as somebody is signed in. */
    private fun run(why: String) {
        if (!active) return
        serviceHost.ensure(why)
        connect()
        plan()
        alive()
        secondNet.keepLooking()
    }

    /**
     * Opens the connection while somebody is signed in. In a build without `FB_SPECIAL_USE` it only stands while the
     * service runs or somebody looks at the app: Android freezes everything else after a moment, and the family would
     * believe that this phone can be reached. In between every sign of life fetches what waits, see [plan].
     */
    private fun connect() {
        val alive = BuildConfig.SPECIAL_USE || serviceHost.running.value || appVisible.value
        if (prefs.unwanted) line.setWanted(false, LinkReason.SignedOut) else line.setWanted(alive, LinkReason.Starting)
    }

    /**
     * The next look at whether everything is all right: when the next sign of life is due. As long as they go out with
     * the pings of the server, this alarm moves ahead of itself and never has to wake the phone.
     */
    private fun plan() = alarms.set(Alarms.Slot.Tick, elapsed() + vitals.restMs(LOOK_TOLERANCE_MS))

    /**
     * Before the phone was unlocked for the first time, Android does not run `androidx.startup`. What our plugins have
     * registered there is started here, because a siren must also ring on a phone that has restarted at night. The
     * other libraries wait for the unlock as usual: they keep their files where nobody can read them yet.
     */
    private fun startNeighbours() {
        val name = ComponentName(app, InitializationProvider::class.java)
        val flags = PackageManager.GET_META_DATA or PackageManager.MATCH_DIRECT_BOOT_UNAWARE
        val entries = runCatching { app.packageManager.getProviderInfo(name, flags).metaData }.getOrNull() ?: return
        for (key in entries.keySet()) {
            if (!key.startsWith("online.fambrella.") || entries.getString(key) != "androidx.startup") continue
            runCatching {
                @Suppress("UNCHECKED_CAST")
                AppInitializer.getInstance(app).initializeComponent(Class.forName(key) as Class<Initializer<Any>>)
            }.onFailure(::failed)
        }
    }

    @OptIn(ExperimentalCoroutinesApi::class, FlowPreview::class)
    private fun watch() {
        // Without a delay, because the outbox tells the end of old calls as soon as it has started.
        scope.launch(start = CoroutineStart.UNDISPATCHED) { outbox.ends.collect { onEnd(it.call, it.delivery) } }
        scope.launch { screens.arrivals.collect { if (it > 0) onArrival() } }
        scope.launch { screens.visible.collect { if (it) onAppVisible() } }
        scope.launch {
            // While the protection is stopped nobody tells this phone what the person has changed in the app. It asks
            // once the app is there or gone, not for every screen that comes and goes.
            var before = false
            screens.visible.debounce(FLICKER_MS).collect { visible ->
                if (_paused.value && (visible || before)) keeper.fetch()
                before = visible
            }
        }
        scope.launch {
            // Somebody may be paying at this moment, here or on another phone, and is protected only once this phone knows.
            combine(screens.visible, _paused, Boolean::and).distinctUntilChanged().collectLatest { waits ->
                while (waits && prefs.closed) {
                    delay(PAID_MS)
                    keeper.fetch()
                }
            }
        }
        scope.launch {
            var first = true
            ports.alerts.filterNotNull().flatMapLatest { combine(it.sos, it.quiet, ::isSilent) }.distinctUntilChanged().collectLatest { silent ->
                // After a restart in the middle of an SOS the plugin may need a moment to remember it.
                if (first && silent == null) delay(PLUGIN_MS)
                first = false
                onSos(silent)
                if (silent != null) leaveAlarm { alarms.set(Alarms.Slot.Sos, elapsed() + it) }
                alarms.cancel(Alarms.Slot.Sos)
            }
        }
        if (!BuildConfig.SPECIAL_USE) scope.launch {
            combine(serviceHost.running, screens.visible, Boolean::or).distinctUntilChanged().collect { if (active) connect() }
        }
        val quiet: Flow<Boolean> = ports.alerts.flatMapLatest { it?.quiet ?: flowOf(false) }.distinctUntilChanged()
        // A change of network takes a moment. That is no reason to make anybody look. Null until something can be said.
        val mood = combine(link.map { it.connected }, serviceHost.running, ::Pair).distinctUntilChanged().transformLatest<_, ServiceNotice.Mood?> { (connected, running) ->
            if (connected) {
                emit(ServiceNotice.Mood.Connected)
            } else if (running) {
                delay(NOTICE_CALM_MS)
                emit(ServiceNotice.Mood.Connecting)
                delay(NOTICE_OFFLINE_MS)
                emit(ServiceNotice.Mood.Offline)
            }
        }.onStart { emit(null) }
        val lines = serviceHost.workers.flatMapLatest { workers ->
            if (workers.isEmpty()) flowOf(emptyList())
            else combine(workers.map { w -> w.status.map { text -> text?.let { it to w.link } } }) { it.filterNotNull() }
        }
        val special = combine(
            _leaving, config.map { (it?.off == true) to (it?.healthCard != null) }.distinctUntilChanged(), _looksPaused, ::Triple,
        )
        scope.launch {
            combine(mood, lines, quiet, serviceHost.running, special) { now, texts, hush, running, (leaves, person) ->
                val (off, healthCard) = person
                val look = if (leaves) ServiceNotice.Look(ServiceNotice.Mood.Leaving)
                else now?.let {
                    ServiceNotice.Look(it, texts.map { line -> line.first }, texts.firstNotNullOfOrNull { line -> line.second }, off, healthCard)
                }
                // "Connected to your family" on a phone where nobody is signed in would tell of a silent SOS.
                notice.update(look, visible = running, frozen = hush && !leaves)
            }.collect { }
        }
    }

    /** Null when no [sos] runs. The plugin says it is not [quiet] any more a moment before it says that it is over. */
    private fun isSilent(sos: OwnSos?, quiet: Boolean): Boolean? = sos?.let { quiet || it.kind == SosKind.Silent }

    /** A call of the queue has come to its end, maybe one from before a restart. */
    private suspend fun onEnd(call: OutCall, delivery: Delivery) {
        val help = call.key.startsWith(HELP)
        if (!help && !call.key.startsWith(ACTION)) return
        val tag = call.key.substringAfter('|', "")
        if (help && delivery !is Delivery.Delivered) {
            // The SOS takes over, and shows itself how far it is. Only when the phone went off in the very moment of the
            // press and stayed off, nobody knows whether it is still needed: then the person is asked to look.
            val late = clock.now() - call.expiresAt > HELP_LATE_MS
            if (!late && callEverybody(call.key)) return
            if (tag.isEmpty()) return tell(HELP_LOST, R.string.fb_core_action_failed, R.string.fb_core_action_failed_text)
        }
        if (tag.isNotEmpty()) buttons.onEnd(tag, delivery)
    }

    /**
     * A screen of ours has appeared, perhaps the card of an alert that nobody has asked for. A good moment to see that
     * everything runs, but no sign that a person is there: only [onTouched] tells that.
     */
    private suspend fun onAppVisible() {
        guards.refresh()
        if (!active) return
        serviceHost.ensure("app")
        serviceHost.retryWorkers()
        line.nudge("screen")
    }

    /** A person has opened the app. */
    private suspend fun onArrival() {
        if (lockScreen.onPerson(isQuiet)) notice.refresh(serviceHost.running.value)
        if (prefs.ended) {
            ready.await()
            startAgain("app")
        }
        if (!active) return
        serviceHost.ensure("app")
        line.nudge(LinkMachine.NUDGE_APP)
    }

    /** A person does something on [screen]. Once a minute is enough, unless somebody has asked meanwhile how they are. */
    fun onTouched(screen: Activity) {
        val question = config.value?.summary?.question?.checkinId
        val at = elapsed()
        if (at - touchedAt < TOUCH_GAP_MS && question == touchedFor) return
        touchedAt = at
        touchedFor = question
        reportActivity(ActivityKind.App, now())
        if (screen !is WithoutPerson) scope.launch { onArrival() }
    }

    @Volatile
    private var touchedAt = -TOUCH_GAP_MS

    @Volatile
    private var touchedFor: String? = null

    /** What only a running process is told, see [PhoneState.listen]. */
    private fun onHeard(what: String) {
        when (what) {
            "screen on" -> line.setAwake(true)
            "screen off" -> line.setAwake(false)
            "doze" -> diary.note("doze", if (phone.dozing) "on" else "off")
            "first unlock" -> scope.launch {
                ready.await()
                if (active) secondNet.keepLooking() else if (_paused.value) secondNet.daily()
            }
            // Somebody may have paid on another phone. Without a service this is only heard while the app is not asleep.
            "unlock" -> if (prefs.closed) keeper.renew() else wakeUp(what)
            "settings" -> scope.launch {
                // Passing Do Not Disturb only counts for channels that are made after it was allowed.
                step { channels.create(texts()) }
                step { guards.refresh() }
            }
            else -> wakeUp(what)
        }
    }

    /** Something has happened that is a good occasion to see to the service and the connection. */
    fun wakeUp(reason: String) = awake {
        ready.await()
        if (!active) return@awake
        serviceHost.ensure(reason)
        line.nudge(reason)
    }

    /** Lets a receiver work for a moment. Android may end the process as soon as it says that it is done. */
    private fun during(pending: PendingResult?, block: suspend () -> Unit) {
        val held = locks.take()
        scope.launch {
            try {
                withTimeoutOrNull(RECEIVER_MS) { block() }
            } finally {
                runCatching { pending?.finish() }
                held.release()
            }
        }
    }

    /** An alarm of the core rings, [late] milliseconds after its time. */
    fun onAlarm(slot: Alarms.Slot, late: Long, pending: PendingResult?) = during(pending) {
        // The battery savers of some makers hold alarms back. Then the diary says why this phone noticed so late.
        if (late > LATE_MS) diary.note("alarm", "$slot, $late ms late")
        else if (BuildConfig.DEBUG) Log.i("fb_core", "alarm: $slot, $late ms late")
        ready.await()
        // A medicine has nothing to do with whether the protection runs.
        if (!active) return@during if (slot == Alarms.Slot.Reminder) reminders.look() else Unit
        // An exact alarm is one of the few moments when Android lets the service start.
        serviceHost.ensure("alarm")
        // Without a right to them Android lets only seven an hour ring while the phone sleeps. So each one sees to
        // everything, and none is spent on a single thing.
        lookAfterEverything("alarm")
    }

    /** Android tells everybody something: switched on, updated, another time. */
    fun onSystem(event: String, pending: PendingResult?) = during(pending) {
        ready.await()
        compareClocks()
        diary.note("system", event)
        if (prefs.lang == null) channels.create(texts())
        lookAfterEverything(event)
        if (!link.value.connected) line.nudge(event)
    }

    /** Checks that everything runs that has to run, and brings it back. Harmless at any time. */
    private suspend fun lookAfterEverything(reason: String) {
        ready.await()
        step { reminders.look() }
        outbox.look()
        step { letGo() }
        if (!active) return
        plan()
        alive()
        serviceHost.ensure(reason)
        line.look()
        keeper.catchUp()
        guards.refresh()
        step { db.prune(clock.now()) }
        if (locks.time.sinceMs() >= AWAKE_NOTE_MS) {
            diary.note("awake", locks.time.text())
            locks.time.restart()
        }
        // On its own, because it may take longer than Android gives an alarm. The service keeps the process alive.
        scope.launch { vitals.ifDue(LOOK_TOLERANCE_MS) }.join()
    }

    /**
     * A job of Android's scheduler, which may stop the process as soon as this returns. False when something urgent
     * could not be sent.
     */
    suspend fun onJob(): Boolean {
        lookAfterEverything("job")
        outbox.retryNow()
        return withTimeoutOrNull(JOB_MS) { outbox.settled() } != null
    }

    /** Once a day while the protection is stopped. False when it should be tried again soon. */
    suspend fun onDailyJob(): Boolean {
        ready.await()
        return !_paused.value || keeper.fetch() != null
    }

    private companion object {
        const val SESSION = "session"
        val SIGNED_OUT = Delivery.Refused(401, null, null)

        /** Begin the queue keys of button presses. */
        const val ACTION = "action:"
        const val HELP = "help:"

        /** The button "I need help", see `docs/api/device.md`. */
        const val HELP_BUTTON = "help"
        const val HELP_LOST = "fb_core_help"

        /** What the server says to a call that needs a licence. */
        const val NO_LICENCE = "licence_required"
        const val HELP_MS = 8_000
        const val HELP_LATE_MS = 10 * 60_000L
        val PRESS_LIFE: Duration = Duration.ofDays(7)
        const val PLUGIN_MS = 5_000L
        const val TOUCH_GAP_MS = 60_000L
        val PAUSE_WAIT: Duration = Duration.ofSeconds(6)
        const val REVOKED = "fb_core_revoked"
        const val STOPPED = "fb_core_stopped"
        const val ENDED = "fb_core_ended"

        /** Envelopes that end what another one has started. */
        val ends = setOf("siren.stop", "sos.end")
        val BUTTON_WAIT: Duration = Duration.ofSeconds(8)
        val RESCUE_PAUSES_MS = longArrayOf(3_000, 10_000, 30_000, 120_000)
        val CHECK_PAUSES_MS = longArrayOf(0, 5_000, 20_000)
        const val RECEIVER_MS = 9_500L
        const val LATE_MS = 2 * 60_000L
        const val JOB_MS = 30_000L
        const val CLEAR_MS = 5_000L
        const val LET_GO_MS = 10 * 60_000L
        const val LET_GO_OFFLINE_MS = 13 * 3600_000L
        const val STAY_AWAKE_MS = 8_000L
        const val AWAKE_NOTE_MS = 6 * 3600_000L
        const val CLOCK_MOVED_MS = 5_000L
        const val CLOCK_SEEN_MS = 1_000L

        /** The server takes a time that is at most so far ahead for now. */
        const val ACTIVITY_AHEAD_MS = 2 * 60_000L
        const val ALIVE_MS = 4 * 60_000L
        const val HOLE_MS = 30 * 60_000L

        /** Long enough for the app to come to the screen. Android freezes a process that nobody needs after ten seconds. */
        const val SETTLE_MS = 5_000L

        /** One screen has gone and the next one comes. Short, because Android soon freezes an app that nobody sees. */
        const val FLICKER_MS = 2_000L

        /** So often this phone asks whether the subscription runs again, while somebody looks at the app. */
        const val PAID_MS = 10_000L
        const val TELL_AGAIN_MS = 6 * 3600_000L
        const val LOOK_TOLERANCE_MS = 60_000L
        const val NOTICE_CALM_MS = 10_000L
        const val NOTICE_OFFLINE_MS = 80_000L
    }
}
