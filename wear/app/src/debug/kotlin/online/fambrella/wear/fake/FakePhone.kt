package online.fambrella.wear.fake

import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import online.fambrella.watchlink.Answer
import online.fambrella.watchlink.Refresh
import online.fambrella.watchlink.Result
import online.fambrella.watchlink.SosEnd
import online.fambrella.watchlink.SosStart
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.WatchLink
import online.fambrella.watchlink.toIso
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.Phone
import online.fambrella.wear.phone.PhoneLink

/** Stands in for the phone and its family: takes every message of the watch and answers like the real one should. */
class FakePhone(private val scope: CoroutineScope, private val toWatch: (Event) -> Unit) : PhoneLink {
    private var scene = Scene.FINE
    private var samples = Samples("tr", System.currentTimeMillis())
    private var summary: Summary? = null
    private var helping: Job? = null

    /** Every message the watch has sent, newest last. */
    val heard = mutableListOf<Pair<String, String>>()

    fun play(scene: Scene, samples: Samples) {
        helping?.cancel()
        this.scene = scene
        this.samples = samples
        summary = scene.summary(samples)
    }

    /** From now on it says no to everything, with the same family. */
    fun refuse() {
        scene = Scene.REFUSING
    }

    override suspend fun phone(): Phone = scene.phone

    override suspend fun summary(): Summary? = summary

    override suspend fun send(path: String, json: String): Boolean {
        if (scene.phone != Phone.CONNECTED) return false
        heard += path to json
        // Only what the pretended family is asked. This file is in no release.
        Log.d("FakePhone", "$path $json")
        scope.launch {
            delay(ANSWER_AFTER)
            answer(path, json.encodeToByteArray())
        }
        return true
    }

    private fun answer(path: String, message: ByteArray) {
        val takes = scene.answers ?: return
        // Every message has a requestId, so any of the shapes can read it.
        val id = WatchLink.decode<Refresh>(message)?.requestId ?: return
        val off = summary?.off == true && (path == WatchLink.OK || path == WatchLink.ASK)
        val nobody = summary?.alarms == false && path == WatchLink.SOS_START
        val ok = takes && !off && !nobody
        if (ok) act(path, message)
        val words = when {
            !ok -> null
            scene.offline && path in LATER -> samples.offline
            WatchLink.decode<Answer>(message)?.token == Samples.MORE -> samples.newEnd
            else -> null
        }
        toWatch(Event.ResultArrived(Result(id, ok, words)))
    }

    private fun act(path: String, message: ByteArray) {
        when (path) {
            WatchLink.REFRESH -> tell { it }
            WatchLink.OK -> tell { it.copy(question = null) }
            WatchLink.ANSWER -> {
                val token = WatchLink.decode<Answer>(message)?.token
                if (token == "tok-ok" || token == "tok-help") tell { it.copy(question = null) }
            }
            WatchLink.SOS_START -> WatchLink.decode<SosStart>(message)?.let(::help)
            WatchLink.SOS_END -> WatchLink.decode<SosEnd>(message)?.let {
                helping?.cancel()
                tell { summary -> summary.copy(mySos = null) }
            }
        }
    }

    /** The family notices one after the other. */
    private fun help(call: SosStart) {
        helping?.cancel()
        helping = scope.launch {
            for (step in 0..4) {
                tell { it.copy(mySos = samples.mine(call.id, call.kind, step)) }
                delay(STEP)
            }
        }
    }

    private fun tell(change: (Summary) -> Summary) {
        val next = change(summary ?: return).copy(updatedAt = System.currentTimeMillis().toIso())
        summary = next
        toWatch(Event.SummaryArrived(next))
    }

    private companion object {
        const val ANSWER_AFTER = 500L
        const val STEP = 2_500L

        /** An SOS does not wait: it goes out as a text message then. */
        val LATER = setOf(WatchLink.OK, WatchLink.ASK, WatchLink.ANSWER, WatchLink.SIREN_ANSWER)
    }
}
