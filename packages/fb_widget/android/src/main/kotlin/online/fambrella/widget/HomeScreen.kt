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
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.core.ActivityKind
import online.fambrella.core.AlertPort
import online.fambrella.core.FbCoreApi
import online.fambrella.core.isSignedIn

/**
 * Keeps the widgets true: it draws them again when something in them has changed. It never wakes the phone for that. The
 * times in them go on while somebody can see them.
 */
internal class HomeScreen(private val context: Context, private val core: FbCoreApi) {
    private val signals = Channel<Unit>(Channel.CONFLATED)
    private val presses = Presses(core.scope, core::now) { answer ->
        val token = answer?.token
        if (token == null) core.sendOk(FOREVER) else core.act(token, wait = FOREVER, id = if (answer.help) "help" else "ok")
    }
    private val calls = Calls(core)
    private val widgets = Widgets(context, core, presses, calls)

    /** Done when all plugins have started. Before that nobody says whether an SOS runs, and a silent one would show. */
    private val started = CompletableDeferred<Unit>()
    private var alert: AlertPort? = null

    fun start() {
        core.onClear {
            presses.forget()
            calls.forget()
        }
        // Signing out during an own SOS ends later, but the names of others go at once.
        core.scope.launch { core.leaving.collect { if (it) calls.forget() } }
        core.scope.launch(start = CoroutineStart.UNDISPATCHED) { core.envelopes.collect { if (calls.heard(it)) signals.trySend(Unit) } }
        // Whoever closes the app sees the widgets next, perhaps in a language that was chosen just now.
        for (flow in listOf(core.session, core.leaving, core.config, core.link, core.looksPaused, core.appVisible, presses.last)) follow(flow)
        // Android runs this after the last plugin has started.
        core.scope.launch(Dispatchers.Main) { started.complete(Unit) }
        core.scope.launch {
            core.awaitReady()
            if (core.queue.isPending("ok")) presses.resume { core.queue.results.first { it.path == "/device/ok" }.delivery }
        }
        core.scope.launch { run(context.getSystemService(PowerManager::class.java)) }
        listen()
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
        // The button may still stand there for a moment after Fambrella has been switched off.
        if (core.isSignedIn && (answer != null || core.config.value?.off != true)) {
            // Only a press is a sign of life, never that something was drawn. The core counts "I'm OK" itself.
            if (answer != null) core.reportActivity(ActivityKind.Answer)
            presses.press(answer)
        }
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
        started.await()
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

    private fun listen() {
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

    private companion object {
        val FOREVER: Duration = Duration.ofDays(1)
    }
}
