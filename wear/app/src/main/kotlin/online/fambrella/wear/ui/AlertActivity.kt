package online.fambrella.wear.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import androidx.activity.compose.setContent
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.platform.LocalView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.material3.AppScaffold
import online.fambrella.watchlink.SosKind
import online.fambrella.wear.app
import online.fambrella.wear.core.Alert
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.phone.Faces
import online.fambrella.wear.text.title
import online.fambrella.wear.ui.theme.FambrellaTheme
import online.fambrella.wear.ui.theme.LocalPhotos

/** Shows alerts over everything, also over the lock of the watch, one after the other until there is none left. */
class AlertActivity : WatchActivity() {
    /** The one the wearer has tapped, or that has just come in. Otherwise, and after it, the most urgent one is shown. */
    private var wanted by mutableStateOf<String?>(null)

    private fun shown(state: WatchState): Alert? = state.alerts.find { it.key == wanted } ?: state.alerts.firstOrNull()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        wanted = intent.data?.schemeSpecificPart
        val core = app.core
        val sendSilent = { core.on(Event.StartSos(SosKind.SILENT)) }
        val openSos = { startActivity(MainActivity.sos(this)) }
        setContent {
            val state by core.state.collectAsStateWithLifecycle()
            val photos by app.faces.all.collectAsStateWithLifecycle()
            val alert = shown(state)
            val over = alert == null && state.notice == null
            val calling = state.openEmergency != null
            var called by remember { mutableStateOf(calling) }
            LaunchedEffect(calling) {
                // A "Yardım lazım" that did not get through has become an SOS.
                if (calling && !called) openSos()
                called = calling
            }
            LaunchedEffect(over) { if (over) finish() }
            if (alert != null) {
                LifecycleResumeEffect(alert.key, alert.envelopeId) {
                    app.lookedAt(alert)
                    onPauseOrDispose { }
                }
                GoOn(alert, state)
            }
            val ringing = alert != null && app.time() < alert.buzzUntil
            val now by rememberNow(if (alert?.due != null) 500 else 5_000, Lifecycle.State.STARTED)
            val view = LocalView.current
            SideEffect { view.keepScreenOn = ringing && now > 0 }
            FambrellaTheme(state.summary?.lang) {
                CompositionLocalProvider(LocalPhotos provides remember(photos) { { photos[Faces.name(it.orEmpty())] } }) {
                    Sleeping(alert?.takeIf { ringing }?.let { LocalResources.current.title(it) }) {
                        Box(Modifier.fillMaxSize().silentSos(sendSilent)) {
                            AppScaffold {
                                AnimatedContent(alert, contentKey = { it?.key }, label = "alert") {
                                    if (it != null) AlertPage(it, state, now, careful(it, core::on), openSos)
                                }
                            }
                            NoticeOverlay(state.notice) { core.on(Event.NoticeRead) }
                        }
                    }
                }
            }
        }
    }

    /** Whoever is on the way to one person sees next who else is waiting for an answer. */
    @Composable
    private fun GoOn(alert: Alert, state: WatchState) {
        var coming by remember(alert.key) { mutableStateOf(alert.coming) }
        LaunchedEffect(alert.key, alert.coming) {
            if (alert.coming && !coming) state.alerts.firstOrNull { !it.coming && !it.seen }?.let { wanted = it.key }
            coming = alert.coming
        }
    }

    /** A finger that meant the page before, or another button, must not answer an alert that has only just appeared. */
    @Composable
    private fun careful(alert: Alert, on: (Event) -> Unit): (Event) -> Unit {
        val since = remember(alert.key, alert.kind) { SystemClock.uptimeMillis() }
        return remember(since, on) { { event -> if (SystemClock.uptimeMillis() - since >= A_GLANCE) on(event) } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        wanted = intent.data?.schemeSpecificPart
    }

    /** A touch or a turn of the crown: whoever does that has noticed. */
    override fun onUserInteraction() {
        super.onUserInteraction()
        shown(app.core.state.value)?.let { app.core.on(Event.AlertSeen(it.key)) }
    }

    companion object {
        private const val A_GLANCE = 500L

        fun intent(context: Context, key: String): Intent =
            Intent(context, AlertActivity::class.java).setData(Uri.fromParts("alert", key, null))
    }
}
