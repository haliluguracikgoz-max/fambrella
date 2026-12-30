package online.fambrella.wear

import android.app.Activity
import android.app.Application
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import androidx.wear.phone.interactions.notifications.BridgingConfig
import androidx.wear.phone.interactions.notifications.BridgingManager
import androidx.wear.tiles.TileService
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch
import online.fambrella.watchlink.WatchLink
import online.fambrella.wear.core.Alert
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.Reducer
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.core.stage
import online.fambrella.wear.core.staleSince
import online.fambrella.wear.phone.DataLayer
import online.fambrella.wear.phone.Faces
import online.fambrella.wear.phone.PhoneLink
import online.fambrella.wear.platform.AlertNotice
import online.fambrella.wear.platform.Buzzer
import online.fambrella.wear.platform.SosService
import online.fambrella.wear.platform.Store
import online.fambrella.wear.platform.Wakeup
import online.fambrella.wear.tile.FamilyTile
import online.fambrella.wear.ui.AlertActivity
import online.fambrella.wear.ui.WatchActivity
import online.fambrella.wear.watchface.FamilyComplication

val Context.app: WatchApp get() = applicationContext as WatchApp

/** Puts the parts together. Screens, tile, watch face and notifications all read the state of [core]. */
open class WatchApp : Application() {
    private val scope: CoroutineScope = MainScope()
    private val store by lazy { Store(this) }
    private val alerts by lazy { AlertNotice(this) }
    private val power by lazy { getSystemService(PowerManager::class.java) }
    private val awake by lazy { power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fambrella:waiting").apply { setReferenceCounted(false) } }
    @Suppress("DEPRECATION")
    internal val light by lazy {
        power.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP, "fambrella:light")
            .apply { setReferenceCounted(false) }
    }
    private var inFront: Activity? = null

    /** The key of the alert on the page for alerts, and all envelopes that have been there. */
    private var onPage: String? = null
    private val looked = mutableSetOf<String>()
    private var ownOnly: Boolean? = null

    val buzzer by lazy { Buzzer(this, scope) }
    val faces by lazy { Faces(this) }
    lateinit var core: WatchCore
        private set

    /** Debug builds can put a pretended phone here. */
    protected open val link: PhoneLink by lazy { DataLayer(this) }

    /** The one clock of the app. */
    open fun time(): Long = System.currentTimeMillis()

    override fun onCreate() {
        super.onCreate()
        core = WatchCore(store.load(), scope, { link }, buzzer::feel, ::changed, ::time)
        registerActivityLifecycleCallbacks(Front())
        shareAlerts()
        scope.launch {
            look()
            core.on(Event.Tick)
        }
    }

    /**
     * Keeps the phone's own notifications for alerts off the wrist, because the watch shows its own. Unless the wearer has
     * switched those off here: then the ones of the phone may come through.
     */
    fun shareAlerts() {
        val own = alerts.allowed
        if (own == ownOnly) return
        try {
            val config = BridgingConfig.Builder(this, true)
            if (own) config.addExcludedTag(WatchLink.BRIDGE_TAG)
            BridgingManager.fromContext(this).setConfig(config.build())
            ownOnly = own
        } catch (_: RuntimeException) {
            // It throws where the system's part is missing or busy. Better an alert twice than a watch that does not start.
        }
    }

    /** After a restart of the watch, an update, or a change in the settings, the system has forgotten what it showed. */
    fun showAgain() {
        shareAlerts()
        val state = core.state.value
        alerts.showAll(state)
        SosService.update(this, state, state)
    }

    /** Asks the Data Layer whether the phone is there and whether its data is newer than ours. */
    suspend fun look() {
        core.on(Event.PhoneChanged(link.phone()))
        val known = core.state.value.summary
        val summary = link.summary()
        // While this was asking, something newer may have come in.
        if (summary != null && summary != known && core.state.value.summary === known) core.on(Event.SummaryArrived(summary))
    }

    /** This alert is on the glass now. */
    fun lookedAt(alert: Alert) {
        onPage = alert.key
        looked += alert.envelopeId
        alerts.hide(alert)
    }

    /** Whoever opens the app finds what is waiting for them, also when notifications are switched off. But only once. */
    fun openUnseen(from: Activity) {
        val state = core.state.value
        if (state.openEmergency != null) return
        val alert = state.alerts.firstOrNull { !it.seen && it.envelopeId !in looked } ?: return
        from.startActivity(AlertActivity.intent(from, alert.key))
    }

    /** Runs [work] and keeps the process alive until what follows from it has been sent. */
    fun finishing(receiver: BroadcastReceiver, work: suspend () -> Unit) {
        val pending = receiver.goAsync()
        scope.launch {
            work()
            core.settle()
            pending.finish()
        }
    }

    private fun changed(before: WatchState, after: WatchState) {
        store.save(before, after)
        if (before.alerts != after.alerts) {
            val eyes = inFront != null && power.isInteractive
            // No alert pushes itself under a finger, nor in front of the wearer's own call for help.
            val free = (inFront as? WatchActivity)?.busy != true && after.openEmergency == null
            alerts.update(before, after, onPage.takeIf { eyes && inFront is AlertActivity }, canOpen = eyes && free)
        }
        buzz(before, after)
        stayAwake(before, after)
        SosService.update(this, before, after)
        if (Reducer.nextDuty(before) != Reducer.nextDuty(after)) Wakeup.plan(this, after)
        // Nothing on the wrist may change in the second in which the wearer calls for help in secret, or in which that ends. The
        // next ordinary news brings what is new.
        val secretly = before.silentRunning != after.silentRunning
        if (!secretly && glance(before) != glance(after)) {
            TileService.getUpdater(this).requestUpdate(FamilyTile::class.java)
            ComplicationDataSourceUpdateRequester.create(this, ComponentName(this, FamilyComplication::class.java)).requestUpdateAll()
        }
    }

    private fun buzz(before: WatchState, after: WatchState) {
        val was = before.ringing(time())
        val rings = after.ringing(time())
        if (was?.envelopeId == rings?.envelopeId) return
        if (rings == null) return buzzer.stop()
        // From Android 14 on no app may light the screen. There it is the raised arm that does it. A quiet alert never rings,
        // so it never comes to this line.
        if (Build.VERSION.SDK_INT < 34) light.acquire(LIGHT)
        buzzer.ring { core.state.value.ringing(time())?.kind }
    }

    /**
     * The arm sinks and the watch goes to sleep, while the quick attempts of a call for help and the answer to a tap are still
     * to come. After three minutes [Wakeup] goes on alone.
     */
    private fun stayAwake(before: WatchState, after: WatchState) {
        fun WatchState.waits() = requests.isNotEmpty() || Reducer.nextDuty(this) != null
        if (before.waits() == after.waits()) return
        if (after.waits()) awake.acquire(3 * 60_000L) else if (awake.isHeld) awake.release()
    }

    /**
     * What tile and watch face show. Drawing them anew costs battery, and most news is about places and batteries. That
     * somebody calls in secret is not in here either: a tile that changes in that very moment would tell.
     */
    private fun glance(state: WatchState): List<Any?> = listOf(
        state.summary?.run {
            listOf(signedIn, off, alarms, lang, emergencyNumber.takeIf { off }, meId, members.map { Triple(it.memberId, it.name, it.state) })
        },
        state.openEmergency?.run { listOf(stage(state.phone), people, refusal) },
        state.staleSince(time()), state.question, state.phone, state.sayingOk, state.notice, state.concern,
    )

    private inner class Front : ActivityLifecycleCallbacks {
        override fun onActivityResumed(activity: Activity) {
            inFront = activity
        }

        override fun onActivityPaused(activity: Activity) {
            if (inFront === activity) inFront = null
        }

        override fun onActivityStopped(activity: Activity) {
            if (activity !is AlertActivity) return
            onPage = null
            alerts.showAll(core.state.value)
        }

        override fun onActivityCreated(activity: Activity, state: Bundle?) = Unit
        override fun onActivityStarted(activity: Activity) = Unit
        override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) = Unit
        override fun onActivityDestroyed(activity: Activity) = Unit
    }

    private companion object {
        const val LIGHT = 10_000L
    }
}
