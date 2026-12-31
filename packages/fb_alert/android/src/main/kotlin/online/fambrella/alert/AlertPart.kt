package online.fambrella.alert

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.os.SystemClock
import android.util.Log
import android.widget.Toast
import androidx.core.content.ContextCompat
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import online.fambrella.alert.board.Alert
import online.fambrella.alert.board.Alerts
import online.fambrella.alert.board.PhoneAlerts
import online.fambrella.alert.card.AlertActivity
import online.fambrella.alert.card.Around
import online.fambrella.alert.card.Press
import online.fambrella.alert.emergency.Dialler
import online.fambrella.alert.health.Health
import online.fambrella.alert.health.HealthNotice
import online.fambrella.alert.own.OwnNotice
import online.fambrella.alert.own.OwnWay
import online.fambrella.alert.own.SosActivity
import online.fambrella.alert.own.SosPages
import online.fambrella.alert.quick.Shortcuts
import online.fambrella.alert.ring.Keeper
import online.fambrella.alert.ring.NotesOnDisk
import online.fambrella.alert.ring.Ringer
import online.fambrella.alert.ring.RingerMode
import online.fambrella.alert.ring.Tune
import online.fambrella.alert.ring.Volume
import online.fambrella.alert.sms.SmsSender
import online.fambrella.alert.sos.PhoneWorld
import online.fambrella.alert.sos.SosDriver
import online.fambrella.alert.sos.SosMarker
import online.fambrella.alert.sos.SosPlan
import online.fambrella.alert.sos.SosRecord
import online.fambrella.alert.sos.SosSetup
import online.fambrella.alert.sos.SosView
import online.fambrella.alert.ui.FullScreen
import online.fambrella.core.ActivityKind
import online.fambrella.core.AlertPort
import online.fambrella.core.Delivery
import online.fambrella.core.DeviceConfig
import online.fambrella.core.Envelope
import online.fambrella.core.FbCore
import online.fambrella.core.FbCoreApi
import online.fambrella.core.OwnSos
import online.fambrella.core.QueueResult
import online.fambrella.core.Ringer as Loudness
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.core.isSignedIn
import online.fambrella.core.text

/**
 * Everything of this plugin that lives as long as the process. It builds the parts and passes on what the server, the
 * phone and the person do. The first one who needs it starts it: the initializer, a receiver, a tile or a screen.
 */
internal class AlertPart private constructor(val app: Context) : AlertPort {
    val core: FbCoreApi = FbCore.get(app)
    val dialler = Dialler(app)
    val health = Health(app, core, dialler)
    val healthNotice = HealthNotice(app, core, health, hushed = { driver.quiet.value })
    private val clock = PhoneClock(app, core::now)
    private val audio = app.getSystemService(AudioManager::class.java)
    private val keeper = Keeper(listOf(Volume(audio), RingerMode(audio)), NotesOnDisk(core.storage.context))
    val ringer = Ringer(
        app, keeper, core.scope,
        ready = { core.service.running.first { it } },
        muted = { core.device.ringer() == Loudness.TotalSilence || audio.isStreamMute(AudioManager.STREAM_ALARM) },
        turnedDown = { alerts.silenceAll() },
    )

    private val marker = SosMarker(core.storage.context)
    private val sender = SmsSender(app)
    private val world = PhoneWorld(app, core, clock, marker, sender)
    val driver = SosDriver(world, core.scope, marker.read())
    private val notice = OwnNotice(app, core)
    private val shortcuts = Shortcuts(app, core)
    val way = OwnWay(core.scope, driver.sos, core.appVisible)

    /** When this process began; what is older comes from before a restart. */
    private val startedMs = SystemClock.elapsedRealtime()

    /** The screen of ours that the person sees. */
    @Volatile var front: FullScreen? = null

    /** What the person has been called to the page of an own SOS for. */
    private var announced: String? = null

    /** The SOS after whose end this phone has offered to tell those who may have got a message by hand. */
    private var offered: String? = null

    /** What rang when the card was in front, see [opened]. */
    @Volatile private var seen: String? = null
    private var doubtedMs = -DOUBT_AGAIN_MS

    private val phone = PhoneAlerts(
        app, core, clock, ringer, ::around, quiet = { driver.quiet.value }, onCrash = { driver.start(SosKind.Crash, null, null, null) },
        way = way::now, isCardOpen = { front.let { it is AlertActivity && !it.isFinishing } },
    )
    val alerts: Alerts = Alerts(phone, core.scope)

    // What the other plugins get

    override val quiet get() = driver.quiet
    override val sos get() = driver.sos

    override fun startSos(kind: SosKind, note: String?, id: String, at: Instant?): String = driver.start(kind, note, id, at)

    /** The person calls for help on a screen of this plugin. */
    fun startSos(kind: SosKind = SosKind.Sos): String = startSos(kind, null, UUID.randomUUID().toString(), null)

    fun standing(): Standing = Standing.of(core.isSignedIn, core.config.value)

    fun canSayOk(): Boolean = Standing.canSayOk(core.isSignedIn, core.config.value)

    /** Somebody whose phone is off may have paid on another one a minute ago, and this one hears of it only now and then. */
    suspend fun askAgain() {
        withTimeoutOrNull(ASK_MS) { core.fetchConfig() }
    }

    /** Starts a silent SOS from a tile or a shortcut. False when nobody would hear it. */
    suspend fun startSilent(): Boolean {
        if (core.session.value == null) withTimeoutOrNull(READY_MS) { core.awaitReady() }
        if (standing() == Standing.Off) askAgain()
        if (standing() != Standing.On) return false
        startSos(SosKind.Silent)
        return true
    }

    /** What there is to say after "I'm OK". [told]: the family knows it. */
    class Said(val words: String, val told: Boolean)

    /** Tells the family that all is well. Null: nothing may be shown now. */
    suspend fun sayOk(): Said? {
        if (core.session.value == null) withTimeoutOrNull(READY_MS) { core.awaitReady() }
        if (core.isSignedIn && !canSayOk()) askAgain()
        val delivery = if (canSayOk()) core.sendOk() else null
        if (driver.quiet.value) return null
        val texts = core.localized(app)
        val words = when (delivery) {
            null -> texts.getString(if (core.isSignedIn) R.string.fb_alert_off_title else R.string.fb_alert_signed_out)
            is Delivery.Delivered -> texts.getString(R.string.fb_alert_told)
            is Delivery.Refused -> delivery.message ?: texts.getString(R.string.fb_alert_not_told)
            Delivery.Waiting, Delivery.Expired -> texts.getString(R.string.fb_alert_waiting)
        }
        return Said(words, delivery is Delivery.Delivered)
    }

    /** Says something above whatever is on the screen. */
    suspend fun toast(words: String) = withContext(Dispatchers.Main) { Toast.makeText(app, words, Toast.LENGTH_LONG).show() }

    /** What the page of an own SOS needs to know besides it. */
    fun sosAround() = SosPages.Around(
        clock.now(), world.setup(), core.config.value?.summary?.members.orEmpty(), dialler.emergencyNumber(),
        online = core.device.network.value != null, radioOff = world.radioOff, byHand = driver.byHand.value,
    )

    /** Opens the finished message in the SMS app. Whether the person presses "send" there nobody can tell us. */
    fun textByHand(from: Activity, key: String) {
        val record = driver.current.value ?: return
        val sms = driver.byHand.value.firstOrNull { it.key == key } ?: return
        dialler.unlocked(from) {
            val opened = runCatching { from.startActivity(sender.compose(sms.phone, world.text(record, sms))) }.isSuccess
            if (opened) driver.openedByHand(key)
        }
    }

    override fun endSos(id: String, reason: SosEnd) = driver.end(id, reason)

    /** Whoever has called for help already does not have to say that they are well. */
    override fun startCrashCountdown(drill: Boolean) {
        if (driver.sos.value == null) alerts.startCrash(core.config.value?.crash?.countdownSec ?: 30, drill)
    }

    override fun stopSound() {
        alerts.silenceAll()
        if (alerts.board.value.sounding == null) ringer.stop()
    }

    override suspend fun emergencyNumber(): String = dialler.emergencyNumber()

    /** The own SOS as Dart gets it: at once, and again after every change. */
    val progress: Flow<JsonObject?> = flow {
        driver.awaitRestored()
        emitAll(
            combine(driver.current, core.config) { record, config ->
                record?.let { SosView.json(it, SosSetup.of(config), sender.possible) }
            }.distinctUntilChanged(),
        )
    }

    /** Lets the person hear the siren. Never while something real rings or while this phone has to be quiet. */
    fun testSiren(lengthMs: Long) {
        if (alerts.board.value.sounding != null || driver.quiet.value) return
        ringer.ring(Tune.Siren, "test ${SystemClock.elapsedRealtime()}", SystemClock.elapsedRealtime(), lengthMs.coerceIn(500, 30_000))
    }

    // What the person presses

    /** What a card needs to know besides its alert. */
    fun around() = Around(clock.now(), dialler.emergencyNumber(), core.config.value?.summary?.members.orEmpty(), core.ports.location?.last())

    /** An answer that needs no screen. Returns when it is known what became of it. */
    suspend fun press(key: String, press: Press) {
        when (press) {
            is Press.Answer -> alerts.answer(key, press.id, press.token)
            Press.AllWell -> alerts.endCrash()
            Press.GetHelp -> {
                val crash = alerts.board.value[Alert.CRASH] ?: return
                alerts.endCrash()
                if (!crash.drill) driver.start(SosKind.Crash, null, null, null)
            }
            else -> Unit
        }
    }

    /** See [AlertReceiver]. */
    suspend fun onBroadcast(intent: Intent, result: Int) {
        when (intent.action) {
            AlertReceiver.PRESSED -> {
                core.reportActivity(ActivityKind.Answer)
                alerts.awaitRestored()
                press(AlertReceiver.keyOf(intent) ?: return, Press.of(intent) ?: return)
            }
            AlertReceiver.WIPED -> {
                alerts.awaitRestored()
                alerts.wiped(AlertReceiver.keyOf(intent) ?: return)
            }
            AlertReceiver.WAKE -> {
                world.wake()
                driver.awaitRestored()
                driver.wake()
            }
            AlertReceiver.SMS_SENT, AlertReceiver.SMS_DELIVERED -> {
                val part = intent.data ?: return
                driver.awaitRestored()
                val report = if (intent.action == AlertReceiver.SMS_SENT) sender.onSent(part, result) else sender.onDelivered(part, intent)
                report?.let { driver.smsResult(it.id, it.key, it.state) }
            }
        }
    }

    // What happens around it

    private fun start() {
        core.ports.alert = this
        core.handle(AlertTypes.all, ::onEnvelope)
        core.handleCritical(alerts::arrived)
        core.onClear {
            alerts.clear()
            driver.clear()
        }
        // First of all: what rings after a restart is put up anew, and the end of the old notification must not be missed.
        core.scope.launch(start = CoroutineStart.UNDISPATCHED) {
            core.notifier.over.collect { guarded { if (!phone.wasRemoved(it)) alerts.tagOver(it) } }
        }
        forever { alerts.run() }
        forever { driver.run() }
        core.queue.results.each(::onSent)
        driver.quiet.each(::beQuiet)
        driver.sos.map { sos -> sos?.takeIf { it.kind != SosKind.Silent }?.id }.distinctUntilChanged().each { if (it != null) alerts.calledForHelp() }
        core.appVisible.each { if (it) opened() }
        way.states.each { ringer.aside.value = it != OwnWay.State.Free }
        // What sounds while the person goes to their own SOS makes room, and comes back afterwards.
        core.scope.launch { way.states.drop(1).collectLatest { guarded { alerts.callAgain() } } }
        // Who gets a message, and whether one can go out, may have changed.
        core.config.each {
            driver.wake()
            doubt(it)
        }
        core.device.network.each { driver.wake() }
        core.scope.launch(Dispatchers.Default) {
            core.awaitReady()
            // Whatever a process that has just started is needed for comes first.
            delay(REHEARSE_MS)
            ringer.rehearse()
        }
        core.scope.launch {
            core.awaitReady()
            // During a silent SOS nothing on the phone may change.
            combine(core.config, driver.quiet, ::Pair).collect { (config, quiet) -> if (!quiet) guarded { healthNotice.follow(config) } }
        }
        core.scope.launch {
            core.awaitReady()
            // What was there at the start is there still: Android keeps the shortcuts.
            combine(core.session, core.leaving, core.config) { _, _, _ -> standing() to canSayOk() }.distinctUntilChanged().drop(1)
                .collect { (standing, canSayOk) -> guarded { shortcuts.refresh(standing, canSayOk) } }
        }
        core.session.each { if (it == null && driver.current.value != null) signedOut() }
        core.scope.launch {
            combine(driver.current, driver.byHand, core.device.network) { record, _, _ -> record }.collectLatest { record ->
                guarded {
                    follow(record)
                    // Some news is that nothing has happened for a while.
                    while (record != null && clock.now() - record.began < SosPlan.UNHEARD_MS) {
                        delay(AGAIN_MS)
                        follow(record)
                    }
                }
            }
        }
    }

    private suspend fun opened() {
        // Whoever opens the app while it rings, for example because Android shows no notification of ours, sees why. But
        // whoever has left the card wants something else in the app, perhaps the button for their own SOS.
        val round = ringing()
        if (round != null && round != seen && way.now == OwnWay.State.Free) AlertActivity.start(app)
        core.awaitReady()
        // Whoever comes back from the SMS app finds the way to the message again. Only our own page has it.
        if (driver.current.value?.over == false && driver.byHand.value.isNotEmpty() && front == null) SosActivity.start(app)
        // In the language of the app, which may just have been changed.
        shortcuts.refresh(standing(), canSayOk())
    }

    /** The card is in front of the person. */
    fun cardSeen() {
        ringing()?.let { seen = it }
    }

    /** What rings now. The next round of a siren is a new one. */
    private fun ringing(): String? = alerts.board.value.sounding?.let { "${it.key}@${it.since.wallMs}" }

    // The SOS of this phone

    /**
     * Shows a loud SOS for as long as it runs: as a notification, and as a page of its own where the person sees nothing of
     * it otherwise. The app has its own page, but only ours can hand over a text message.
     */
    private fun follow(record: SosRecord?) {
        listenToRadio(record != null)
        val byHand = driver.byHand.value.isNotEmpty()
        val running = record?.takeIf { it.loud && !it.over }
        if (running == null) {
            announced = null
            notice.show(null, null, call = false)
            if (record != null) offerToTell(record)
            return
        }
        val news = "${running.id} $byHand"
        // One from before a restart was announced then.
        val begunNow = running.began.boot == clock.now().boot && running.began.elapsedMs >= startedMs
        val call = news != announced && (byHand || begunNow)
        announced = news
        val front = front
        val hidden = when {
            !call || front is SosActivity -> false
            front != null -> !SosActivity.start(front)
            core.appVisible.value -> byHand && !SosActivity.start(app)
            else -> true
        }
        notice.show(running, SosPages(core.localized(app)).running(running, sosAround()), call = hidden)
    }

    /** The person has ended it in the app. Whoever may have a message by hand is told by hand, and only our page offers that. */
    private fun offerToTell(record: SosRecord) {
        val ending = record.ending?.takeIf { it.confirmed } ?: return
        // Later whoever opens the app needs something else, perhaps the button.
        if (record.id == offered || clock.now() - ending.since > OFFER_MS || driver.byHand.value.none { it.what == SosRecord.Sms.What.Clear }) return
        offered = record.id
        if (core.appVisible.value && front !is SosActivity) SosActivity.start(app, ended = record.id)
    }

    /** The server no longer counts our SOS as running, perhaps because its end got lost. Only the server can say so. */
    private fun doubt(config: DeviceConfig?) {
        val r = driver.current.value?.takeIf { !it.over } ?: return
        val now = clock.now()
        val accepted = r.accepted ?: return
        val known = config == null || r.isCalled(config.sos.activeId) || config.summary?.sos.orEmpty().any { r.isCalled(it.sosId) }
        // A configuration from before the SOS knows nothing of it yet.
        if (known || now - accepted < DOUBT_AFTER_MS || SystemClock.elapsedRealtime() - doubtedMs < DOUBT_AGAIN_MS) return
        doubtedMs = SystemClock.elapsedRealtime()
        driver.doubted()
    }

    /**
     * Signed out in the middle of an SOS, or while the last messages about one are on their way: that goes on without the
     * account, so what the core has wiped is written once more.
     */
    private suspend fun signedOut() {
        delay(WIPED_MS)
        driver.writeAgain()
        notice.forget()
        follow(driver.current.value)
    }

    /** Hears when text messages can go out again. Only while there may be some. */
    private val radio = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = driver.radioBack()
    }
    private var listening = false

    private fun listenToRadio(on: Boolean) {
        if (on == listening) return
        listening = on
        if (!on) return app.unregisterReceiver(radio)
        val changes = IntentFilter(Intent.ACTION_AIRPLANE_MODE_CHANGED).apply { addAction(SIM_CHANGED) }
        // Only Android itself can send these two, and one of them does not come from the system but from the telephone part.
        ContextCompat.registerReceiver(app, radio, changes, ContextCompat.RECEIVER_EXPORTED)
    }

    private suspend fun onEnvelope(envelope: Envelope): Boolean {
        val data = envelope.data
        when (envelope.type) {
            AlertTypes.SIREN_STOP -> alerts.over("siren:${data.text("sirenId")}")
            AlertTypes.SOS_END -> {
                alerts.over("sos:${data.text("sosId")}")
                driver.awaitRestored()
                driver.endedElsewhere(data)
            }
            AlertTypes.SOS_UPDATE -> alerts.moved("sos:${data.text("sosId")}", data)
            AlertTypes.SOS_REACH -> {
                driver.awaitRestored()
                driver.reached(data)
            }
            else -> return alerts.arrived(envelope)
        }
        // Good news that comes with it is shown by the core.
        return envelope.notify == null
    }

    private suspend fun onSent(result: QueueResult) {
        val id = PhoneWorld.idOf(result.key) ?: return
        driver.awaitRestored()
        when (val end = result.delivery) {
            is Delivery.Delivered -> driver.answered(id, end.body)
            is Delivery.Refused -> driver.refused(id)
            // Something newer has taken its place.
            Delivery.Expired, Delivery.Waiting -> Unit
        }
    }

    private var wasQuiet = false

    /** During a silent SOS nothing on this phone may make a sound, also not what other apps do. */
    private fun beQuiet(on: Boolean) {
        if (on) {
            // Without access to Do Not Disturb Android allows no more than vibration.
            if (!keeper.turn(RingerMode.RINGER, AudioManager.RINGER_MODE_SILENT) && audio.ringerMode == AudioManager.RINGER_MODE_NORMAL) {
                keeper.turn(RingerMode.RINGER, AudioManager.RINGER_MODE_VIBRATE)
            }
            alerts.hush(true)
        } else {
            keeper.putBack(RingerMode.RINGER)
            if (wasQuiet) alerts.hush(false)
        }
        wasQuiet = on
    }

    /** What goes wrong with one thing must not keep the next one from being heard. */
    private fun <T> Flow<T>.each(what: suspend (T) -> Unit) {
        core.scope.launch { collect { guarded { what(it) } } }
    }

    private fun forever(what: suspend () -> Unit) {
        core.scope.launch {
            var pauseMs = 1000L
            while (true) {
                guarded(what)
                delay(pauseMs)
                pauseMs = (pauseMs * 2).coerceAtMost(60_000)
            }
        }
    }

    private suspend fun guarded(what: suspend () -> Unit) {
        try {
            what()
        } catch (e: Exception) {
            currentCoroutineContext().ensureActive()
            Log.w("FbAlert", "Something went wrong: ${e.javaClass.simpleName}")
        }
    }

    companion object {
        /** So soon after its end an SOS is still what the person is busy with. */
        private const val OFFER_MS = 10_000L
        private const val READY_MS = 3000L
        private const val ASK_MS = 2500L
        private const val AGAIN_MS = 5000L

        private const val REHEARSE_MS = 1500L

        /** So long the core may need to wipe everything after somebody has signed out. */
        private const val WIPED_MS = 6000L
        private const val DOUBT_AFTER_MS = 60_000L
        private const val DOUBT_AGAIN_MS = 600_000L

        /** Not in the SDK by name, but every version of Android sends it. */
        private const val SIM_CHANGED = "android.intent.action.SIM_STATE_CHANGED"

        @Volatile
        private var instance: AlertPart? = null

        fun get(context: Context): AlertPart = instance ?: synchronized(this) {
            instance ?: AlertPart(context.applicationContext ?: context).also {
                instance = it
                it.start()
            }
        }
    }
}
