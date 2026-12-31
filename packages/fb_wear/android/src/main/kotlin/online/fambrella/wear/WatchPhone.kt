package online.fambrella.wear

import android.content.Context
import android.util.Log
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.consumeEach
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import online.fambrella.core.AlertPort
import online.fambrella.core.FbCoreApi
import online.fambrella.watchlink.WatchLink

/**
 * The phone side of the watch link: what the watch is told and what it asks for. See `wear/PROTOCOL.md`.
 *
 * [line] runs one thing at a time, so that everything takes its turn in the order in which it happened, and the watch
 * hears it in this order. Whatever has to wait lets the next one go on. [awake] keeps the phone from falling asleep
 * over something the watch waits for.
 */
internal class WatchPhone(
    context: Context,
    private val core: FbCoreApi,
    private val watches: Watches,
    clock: WatchClock,
    health: Boolean,
    private val line: CoroutineDispatcher,
    private val awake: suspend (work: suspend () -> Unit) -> Unit,
) {
    private val summary = SummaryPost(context, core, watches, clock, health)
    private val photos = PhotoPost(core, watches)
    private val alerts = AlertPost(core, watches, clock)
    private val sos = WatchSos(core)
    private val ok = WatchOk(core, clock)
    private val requests = Requests(context, core, summary, alerts, sos, ok, Opener(context, core), clock)

    /** The summary may have changed. */
    private val news = Channel<Unit>(Channel.CONFLATED)

    /** There may be other photos, or some that can be loaded now. */
    private val newFaces = Channel<Unit>(Channel.CONFLATED)

    /** Whether there is anybody to write for. Most people have no watch, and then nothing is written. */
    @Volatile private var anyWatch = false
    private var lookedAt: Instant = Instant.EPOCH
    private var alert: AlertPort? = null

    fun start() {
        core.onClear {
            alerts.forget()
            sos.forget()
            ok.forget()
        }
        // Signing out during an own SOS ends later, but what is known of others goes at once.
        follow(core.leaving) { if (it) inOrder("leaving") { alerts.forget() } }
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
        for (flow in listOf(core.session, core.leaving, core.config, core.link, core.looksPaused)) follow(flow) { news.trySend(Unit) }
        follow(core.config) { newFaces.trySend(Unit) }
        follow(core.link.map { it.connected }.distinctUntilChanged()) { connected -> if (connected) newFaces.trySend(Unit) }
        core.scope.launch(line) {
            look()
            news.consumeEach {
                if (alert == null) alert = core.ports.alert?.also(::follow)
                // Right after a restart of the phone, Google's services may not know the watch yet.
                if (!anyWatch && Duration.between(lookedAt, core.now()) >= LOOK_AGAIN) look()
                if (anyWatch) awake { attempt("summary") { summary.write() } }
                // Things that belong together often change one right after the other.
                delay(TOGETHER_MS)
            }
        }
        // Photos take their time. What happens meanwhile does not wait for them.
        core.scope.launch(line) { newFaces.consumeEach { if (anyWatch) attempt("photos") { photos.write() } } }
        // Android runs this after the last plugin has started.
        core.scope.launch(Dispatchers.Main) { news.trySend(Unit) }
    }

    /** A message from a watch. Returns at once: a call for help must not stand behind a question about the family. */
    fun received(node: String, path: String, bytes: ByteArray) {
        found()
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
        lookedAt = core.now()
        if (watches.withApp().isNotEmpty()) found() else anyWatch = false
    }

    /** There is a watch. One that is new gets everything. */
    private fun found() {
        if (anyWatch) return
        anyWatch = true
        news.trySend(Unit)
        newFaces.trySend(Unit)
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
        val LOOK_AGAIN: Duration = Duration.ofMinutes(10)
    }
}
