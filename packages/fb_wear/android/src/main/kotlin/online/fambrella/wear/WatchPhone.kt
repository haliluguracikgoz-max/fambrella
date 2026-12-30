package online.fambrella.wear

import android.content.Context
import android.util.Log
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.consumeEach
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import online.fambrella.core.AlertPort
import online.fambrella.core.FbCoreApi
import online.fambrella.watchlink.WatchLink

/**
 * The phone side of the watch link: what the watch is told and what it asks for. See `wear/PROTOCOL.md`.
 *
 * [line] does one thing after the other, so that the watch hears things in the order in which they happened. [awake]
 * keeps the phone from falling asleep over something the watch waits for.
 */
internal class WatchPhone(
    context: Context,
    private val core: FbCoreApi,
    private val watches: Watches,
    health: Boolean,
    private val line: CoroutineDispatcher,
    private val awake: suspend (work: suspend () -> Unit) -> Unit,
) {
    private val summary = SummaryPost(context, core, watches, health)
    private val photos = PhotoPost(core, watches)
    private val alerts = AlertPost(core, watches)
    private val sos = WatchSos(core)
    private val requests = Requests(context, core, summary, alerts, sos, Opener(context, core))

    private val news = Channel<Unit>(Channel.CONFLATED)

    /** Whether there is anybody to write for. Most people have no watch, and then nothing is written. */
    @Volatile private var anyWatch = false
    private var alert: AlertPort? = null

    fun start() {
        core.onClear {
            alerts.forget()
            sos.forget()
        }
        follow(core.notifier.over) { tag -> inOrder("end") { alerts.over(tag) } }
        follow(core.envelopes) { envelope ->
            inOrder("alert") {
                // The way to the wrist can be blocked for a moment without anybody noticing.
                if (alerts.arrived(envelope) && anyWatch) {
                    delay(AGAIN_MS)
                    alerts.catchUp()
                }
            }
        }
        for (flow in listOf(core.session, core.config, core.link, core.paused)) follow(flow) { news.trySend(Unit) }
        core.scope.launch(line) {
            look()
            news.consumeEach {
                if (alert == null) alert = core.ports.alert?.also(::follow)
                if (anyWatch) write()
                // Things that belong together often change one right after the other.
                delay(TOGETHER_MS)
            }
        }
        // Android runs this after the last plugin has started.
        core.scope.launch(Dispatchers.Main) { news.trySend(Unit) }
    }

    /** A message from a watch. Returns at once: a call for help must not stand behind a question about the family. */
    fun received(node: String, path: String, bytes: ByteArray) {
        anyWatch = true
        core.scope.launch {
            awake {
                core.service.wake("watch")
                attempt("answer") {
                    requests.handle(path, bytes) { result -> watches.send(node, WatchLink.RESULT, WatchLink.encode(result)) }
                }
            }
        }
    }

    /** A watch has come or gone, or it has got our app. */
    fun changed() {
        core.service.wake("watch")
        inOrder("alert") {
            alerts.catchUp()
            look()
            news.trySend(Unit)
        }
    }

    /** What the settings page says about it, in the words of `WatchState` in Dart. */
    suspend fun state(): String {
        val mine = watches.withApp()
        return when {
            mine.any { it.inReach } -> "connected"
            mine.isNotEmpty() -> "away"
            watches.anyConnected() -> "appMissing"
            else -> "none"
        }
    }

    private suspend fun look() {
        anyWatch = watches.withApp().isNotEmpty()
    }

    private suspend fun write() {
        awake { attempt("summary") { summary.write() } }
        // Photos take their time. What happens meanwhile does not wait for them.
        core.scope.launch { attempt("photos") { photos.write() } }
    }

    private fun follow(alert: AlertPort) {
        follow(alert.sos) { news.trySend(Unit) }
        follow(alert.quiet) { quiet -> if (!quiet) inOrder("alert") { alerts.catchUp() } }
    }

    private fun <T> follow(flow: Flow<T>, onEach: (T) -> Unit) {
        core.scope.launch(line, CoroutineStart.UNDISPATCHED) { flow.collect { onEach(it) } }
    }

    /** Begins at once and does not hold up what comes next, but takes its place in line before it. */
    private fun inOrder(what: String, does: suspend () -> Unit) {
        core.scope.launch(line, CoroutineStart.UNDISPATCHED) { awake { attempt(what, does) } }
    }

    /** One fault must not end everything that follows. */
    private suspend fun attempt(what: String, does: suspend () -> Unit) {
        try {
            does()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.w("fb_wear", "$what: ${e.javaClass.simpleName}")
        }
    }

    private companion object {
        const val TOGETHER_MS = 150L
        const val AGAIN_MS = 5_000L
    }
}
