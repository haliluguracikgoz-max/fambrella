package online.fambrella.wear.ui

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.navigation.NavHostController
import androidx.wear.ambient.AmbientLifecycleObserver
import androidx.wear.compose.foundation.LocalReduceMotion
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.navigation.SwipeDismissableNavHost
import androidx.wear.compose.navigation.composable
import androidx.wear.compose.navigation.rememberSwipeDismissableNavController
import kotlinx.coroutines.delay
import online.fambrella.watchlink.EndReason
import online.fambrella.watchlink.SosKind
import online.fambrella.wear.WatchApp
import online.fambrella.wear.app
import online.fambrella.wear.core.AlertKind
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.Phone
import online.fambrella.wear.core.emergencyNumber
import online.fambrella.wear.core.updatedAt
import online.fambrella.wear.phone.Faces
import online.fambrella.wear.text.title
import online.fambrella.wear.ui.theme.FambrellaTheme
import online.fambrella.wear.ui.theme.LocalPhotos

private object Way {
    const val HOME = "home"
    const val PERSON = "person"
    const val SOS = "sos"
    const val SILENT = "silent"
    const val END = "end"
    const val ALLOW = "allow"
}

/** What the pages need from the system around the app. */
interface Outside {
    val notificationsAllowed: Boolean

    /** The watch has a lock of its own, which closes when it is taken off. Only then may an SOS end here. */
    val canEndSos: Boolean

    /** True once in the life of the app: the moment to say by itself why alerts matter. */
    fun offerAlertsOnce(): Boolean

    /** Asks for the permission, or opens the settings when the system no longer asks. */
    fun allowNotifications()
    fun callEmergency(number: String)
    fun openAppOnPhone()
    fun openAlert(key: String)

    /** A tap on the tile has opened the app, and more has come of it: it no longer closes by itself. */
    fun stay()

    /** Or nothing has, and it goes again. */
    fun leave()
}

/** Older than this, the watch asks the phone for news as soon as somebody looks. */
private const val REFRESH_AFTER = 2 * 60_000L

/**
 * The app as the wearer walks through it. [sosWanted] counts how often the SOS page was asked for from outside. [passing]: a tap
 * on the tile has opened it, only to show what becomes of that.
 */
@Composable
fun Screens(app: WatchApp, outside: Outside, sosWanted: Int, passing: Boolean = false) {
    val state by app.core.state.collectAsStateWithLifecycle()
    val photos by app.faces.all.collectAsStateWithLifecycle()
    val now by rememberNow()
    val on = app.core::on
    val hold = remember { Hold(app.buzzer::step) }
    var waited by remember { mutableStateOf(false) }
    var round by remember { mutableIntStateOf(0) }
    val nav = rememberSwipeDismissableNavController()
    val sendSilent = remember {
        {
            on(Event.StartSos(SosKind.SILENT))
            // Back to the most harmless page there is.
            nav.popBackStack(Way.HOME, inclusive = false)
            Unit
        }
    }
    val callEmergency = { outside.callEmergency(state.emergencyNumber) }
    fun open(way: String) = nav.navigate(way) { launchSingleTop = true }

    WhileVisible(app, round) { waited = it }
    LaunchedEffect(sosWanted) { if (sosWanted > 0) open(Way.SOS) }
    FollowSos(state.openEmergency != null, nav)
    LaunchedEffect(state.family != null, passing) {
        if (!passing && state.family != null && !outside.notificationsAllowed && outside.offerAlertsOnce()) open(Way.ALLOW)
    }
    if (passing) {
        LaunchedEffect(state.asking, state.notice, state.openEmergency != null) {
            if (state.openEmergency != null) outside.stay() else if (!state.asking && state.notice == null) outside.leave()
        }
    }

    FambrellaTheme(state.summary?.lang) {
        CompositionLocalProvider(LocalPhotos provides remember(photos) { { photos[Faces.name(it.orEmpty())] } }) {
            Sleeping(state.openEmergency?.let { LocalResources.current.title(it, state.phone) }) {
                Box(Modifier.fillMaxSize().silentSos(sendSilent)) {
                    AppScaffold {
                        SwipeDismissableNavHost(nav, startDestination = Way.HOME) {
                            composable(Way.HOME) {
                                val openSos = { open(Way.SOS) }
                                val openAllow = if (outside.notificationsAllowed) null else ({ open(Way.ALLOW) })
                                if (state.off) {
                                    // Another button in the first place: whoever has the page open sees it from the top again.
                                    key(state.sosWorks) {
                                        OffPage(state, now, hold, on, openSos, outside::openAlert, callEmergency, openAllow)
                                    }
                                } else if (state.family != null) {
                                    HomePage(
                                        state, now, hold, on,
                                        openPerson = { id ->
                                            // Whoever has called for help needs an answer more than a look at their page.
                                            val calls = state.alerts.find { it.kind == AlertKind.SOS && it.memberId == id }
                                            if (calls != null) outside.openAlert(calls.key) else open("${Way.PERSON}/$id")
                                        },
                                        openSos = openSos,
                                        openAlert = outside::openAlert,
                                        openAllow = openAllow,
                                    )
                                } else {
                                    NoFamilyPage(state, waited, hold, on, openSos, outside::openAppOnPhone) { round++ }
                                }
                            }
                            composable("${Way.PERSON}/{id}") { entry ->
                                val member = state.family?.members?.find { it.memberId == entry.arguments?.getString("id") }
                                if (member != null) PersonPage(member, state, now, on)
                                // They have left the family, or the watch no longer knows any.
                                LaunchedEffect(member == null) { if (member == null) nav.popBackStack(Way.HOME, inclusive = false) }
                            }
                            composable(Way.SOS) {
                                if (state.openEmergency != null) {
                                    val onPhone = { state.openEmergency?.let { on(Event.Open("fambrella://sos/${it.id}")) } ?: Unit }
                                    LivePage(state, outside.canEndSos, { open("${Way.END}/$it") }, onPhone, callEmergency)
                                } else if (!state.sosWorks) {
                                    NoSosPage(state, callEmergency)
                                } else {
                                    SosPage(state, hold, on, { open(Way.SILENT) }, callEmergency)
                                }
                            }
                            composable(Way.SILENT) { SilentPage(sendSilent) }
                            composable("${Way.END}/{reason}") { entry ->
                                val reason = EndReason.valueOf(entry.arguments?.getString("reason") ?: EndReason.SAFE.name)
                                val told = state.emergency?.let { it.left || it.accepted } ?: true
                                // It may leave while this question is open. From then on a watch without a lock cannot end it.
                                val mayEnd = !told || outside.canEndSos
                                LaunchedEffect(mayEnd) { if (!mayEnd) nav.popBackStack() }
                                EndPage(reason, told) { if (mayEnd) on(Event.EndSos(reason)) }
                            }
                            composable(Way.ALLOW) {
                                AllowPage {
                                    outside.allowNotifications()
                                    nav.popBackStack()
                                }
                            }
                        }
                    }
                    if (passing) PassingPage(state.asking)
                    HoldOverlay(hold)
                    NoticeOverlay(state.notice) { on(Event.NoticeRead) }
                }
            }
        }
    }
}

/** The wearer's SOS takes the screen as soon as it begins, wherever that was. Once it is over, the home screen is back. */
@Composable
private fun FollowSos(running: Boolean, nav: NavHostController) {
    var was by remember { mutableStateOf(running) }
    LaunchedEffect(running) {
        if (running && !was && nav.currentDestination?.route != Way.SOS) nav.navigate(Way.SOS) { popUpTo(Way.HOME) }
        if (was && !running) nav.popBackStack(Way.HOME, inclusive = false)
        was = running
    }
}

/** While somebody looks: fresh news at once, and a look at the phone every few seconds as long as it is away. */
@Composable
private fun WhileVisible(app: WatchApp, round: Int, waited: (Boolean) -> Unit) {
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(owner, round) {
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            waited(false)
            app.look()
            val updated = app.core.state.value.updatedAt ?: 0
            if (app.time() - updated > REFRESH_AFTER) app.core.on(Event.Refresh)
            var passes = 0
            while (true) {
                delay(5_000)
                passes++
                if (passes == 2) waited(true)
                if (passes % 3 == 0 && app.core.state.value.phone != Phone.CONNECTED) app.look()
            }
        }
    }
}

/** The time for everything that says "2 saattir": often enough to be right, seldom enough to cost nothing. */
@Composable
fun rememberNow(every: Long = 10_000, during: Lifecycle.State = Lifecycle.State.RESUMED): State<Long> {
    val app = LocalContext.current.app
    val now = remember { mutableLongStateOf(app.time()) }
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(owner, every, during) {
        owner.lifecycle.repeatOnLifecycle(during) {
            while (true) {
                now.longValue = app.time()
                delay(every - now.longValue % every)
            }
        }
    }
    return now
}

/**
 * As long as there is a [line], the app stays on the sleeping screen, reduced to that line and the time. Below it everything
 * stands still: a ring that went on turning there unseen would empty the battery.
 *
 * The observer works on every watch; what Compose offers for this (`rememberAmbientModeManager`) stops the app on watches
 * without the newest system libraries.
 */
@Composable
fun Sleeping(line: String?, content: @Composable () -> Unit) {
    var asleep by remember { mutableStateOf<Long?>(null) }
    if (line != null) ObserveSleep { asleep = it }
    CompositionLocalProvider(LocalReduceMotion provides (LocalReduceMotion.current || asleep != null), content)
    asleep?.let { AmbientPage(line.orEmpty(), it) }
}

/** Tells the time at which the watch has gone to sleep or the minute has changed, and null when it is awake. */
@Composable
private fun ObserveSleep(tell: (Long?) -> Unit) {
    val activity = LocalActivity.current ?: return
    val owner = LocalLifecycleOwner.current
    val told by rememberUpdatedState(tell)
    DisposableEffect(activity, owner) {
        val observer = AmbientLifecycleObserver(
            activity,
            object : AmbientLifecycleObserver.AmbientLifecycleCallback {
                override fun onEnterAmbient(ambientDetails: AmbientLifecycleObserver.AmbientDetails) = told(activity.app.time())
                override fun onUpdateAmbient() = told(activity.app.time())
                override fun onExitAmbient() = told(null)
            },
        )
        owner.lifecycle.addObserver(observer)
        onDispose {
            told(null)
            owner.lifecycle.removeObserver(observer)
            // Nobody tells it that this is the end, and it would hold the app on the sleeping screen.
            val state = owner.lifecycle.currentState
            if (state.isAtLeast(Lifecycle.State.RESUMED)) observer.onPause(owner)
            if (state.isAtLeast(Lifecycle.State.STARTED)) observer.onStop(owner)
            if (state.isAtLeast(Lifecycle.State.CREATED)) observer.onDestroy(owner)
        }
    }
}
