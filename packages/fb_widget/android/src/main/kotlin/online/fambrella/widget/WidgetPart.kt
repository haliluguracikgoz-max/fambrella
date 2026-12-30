package online.fambrella.widget

import android.content.BroadcastReceiver
import android.content.ComponentCallbacks
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.Configuration
import android.os.PowerManager
import android.util.Log
import androidx.core.content.ContextCompat
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.core.AlertPort
import online.fambrella.core.FbCoreApi

/**
 * Everything of this plugin that lives as long as the process: it draws the widgets again when something in them has
 * changed. It never wakes the phone for that. The times in them go on while somebody can see them.
 */
internal object WidgetPart {
    private val signals = Channel<Unit>(Channel.CONFLATED)
    private lateinit var core: FbCoreApi
    private lateinit var presses: Presses
    private lateinit var widgets: Widgets
    private var alert: AlertPort? = null

    /** Before the first unlock the core starts its plugins itself, and afterwards Android may do it once more. */
    @Synchronized
    fun start(context: Context, core: FbCoreApi) {
        if (::core.isInitialized) return
        val app = context.applicationContext
        this.core = core
        presses = Presses(core.scope, core::now) { answer ->
            val token = answer?.token
            if (token == null) core.sendOk(FOREVER) else core.act(token, wait = FOREVER, id = if (answer.help) "help" else "ok")
        }
        widgets = Widgets(app, core, presses)
        core.onClear { presses.forget() }
        for (flow in listOf(core.session, core.config, core.link, core.paused, presses.last)) follow(flow)
        // Android runs this after the last plugin has started.
        core.scope.launch(Dispatchers.Main) { signals.trySend(Unit) }
        core.scope.launch {
            core.awaitReady()
            if (core.queue.isPending("ok")) presses.resume { core.queue.results.first { it.path == "/device/ok" }.delivery }
        }
        core.scope.launch { run(app.getSystemService(PowerManager::class.java)) }
        listen(app)
    }

    /** Draws what has changed, and the widgets [again] in any case. */
    suspend fun draw(again: Collection<Int> = emptyList()) {
        widgets.forget(again)
        attempt()
        // Time may change something in them sooner than before.
        signals.trySend(Unit)
    }

    /** Everything again, because the app says so. */
    suspend fun refresh() = draw(widgets.shown())

    /** A press on a widget. Returns when there is nothing more to see of it for now. */
    suspend fun press(answer: Answer?) {
        core.awaitReady()
        if (core.session.value != null) presses.press(answer)
        attempt()
        if (presses.last.value?.state == Press.State.Sent) {
            // A phone whose protection is off lets the process sleep right after this.
            delay(Press.GLANCE.toMillis())
            attempt()
        }
    }

    private fun follow(flow: StateFlow<*>) {
        core.scope.launch { flow.collect { signals.trySend(Unit) } }
    }

    private suspend fun run(power: PowerManager) {
        while (true) {
            if (alert == null) alert = core.ports.alert?.also { follow(it.sos); follow(it.quiet) }
            val next = attempt()
            core.scope.launch { if (widgets.loadFaces()) refresh() }
            if (next == null) {
                signals.receive()
            } else {
                val pause = Duration.between(core.now(), next).toMillis().coerceAtLeast(200)
                val signal = withTimeoutOrNull(pause) { signals.receive() }
                // Nobody looks at it now. The screen says when that changes.
                if (signal == null && !power.isInteractive) signals.receive()
            }
            // Things that belong together often change one right after the other.
            delay(60)
        }
    }

    /** Draws and returns when time alone will change something. The home screen is somebody else's: its faults must not end ours. */
    private suspend fun attempt(): Instant? = try {
        widgets.draw()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        Log.w("fb_widget", "not drawn: ${e.javaClass.simpleName}")
        null
    }

    private fun listen(context: Context) {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                signals.trySend(Unit)
            }
        }
        val events = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_TIME_CHANGED)
            addAction(Intent.ACTION_TIMEZONE_CHANGED)
        }
        ContextCompat.registerReceiver(context, receiver, events, ContextCompat.RECEIVER_NOT_EXPORTED)
        // Language, text size and screen.
        context.registerComponentCallbacks(object : ComponentCallbacks {
            override fun onConfigurationChanged(config: Configuration) {
                signals.trySend(Unit)
            }

            @Deprecated("Android no longer calls it.")
            override fun onLowMemory() = Unit
        })
    }

    private val FOREVER: Duration = Duration.ofDays(1)
}
