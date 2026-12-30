package online.fambrella.harness

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import java.time.Duration
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.ActivityKind
import online.fambrella.core.AlertPort
import online.fambrella.core.FbCore
import online.fambrella.core.FbCoreApi
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind

/**
 * Commands from a terminal that need no screen, for example
 * `adb shell am broadcast -n online.fambrella.harness/.CommandReceiver --es do ok`. The answer is in the log under
 * `HARNESS`. Such a receiver must never be in the real app: every other app could use it.
 */
class CommandReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val what = intent.getStringExtra("do") ?: return
        val text = intent.getStringExtra("text").orEmpty()
        val core = FbCore.get(context)
        val pending = goAsync()
        core.scope.launch {
            try {
                core.awaitReady()
                val answer: Any? = when (what) {
                    // Something that must arrive: text is the path.
                    "queue" -> core.queue.enqueue(text, buildJsonObject { put("at", core.now().toString()) }).await(Duration.ofSeconds(5))
                    "ok" -> core.sendOk(Duration.ofSeconds(5))
                    "act" -> core.act(text, wait = Duration.ofSeconds(8))
                    "help" -> core.act(text, wait = Duration.ofSeconds(8), id = "help")
                    "activity" -> core.reportActivity(ActivityKind.App)
                    "life" -> core.signOfLife("harness")
                    "pause" -> core.pause()
                    "resume" -> core.resume()
                    "link" -> core.link.value
                    "guards" -> core.guards.states.value.entries.joinToString { "${it.key.id}=${it.value.id}" }
                    "reminders" -> core.reminders.upcoming.value.joinToString { "${it.kind} ${it.at}" }
                    "paused" -> core.paused.value
                    // "alone on" leaves alerts to the core from the next process on, "alone off" gives them back.
                    "alone" -> Alone(context).run {
                        on = text == "on"
                        on
                    }
                    // An SOS without fb_alert, to see what the core does meanwhile: "sos silent", then "sos-end".
                    "sos" -> stand(core).startSos(SosKind.entries.firstOrNull { it.id == text } ?: SosKind.Sos)
                    "sos-end" -> stand(core).run { sos.value?.let { endSos(it.id, SosEnd.Safe) } }
                    // The line of the worker changes much faster than Android takes it. In the end the last one has to be there.
                    "lines" -> repeat(30) {
                        HarnessWorker.line.value = "line ${it + 1} of 30"
                        delay(30)
                    }
                    else -> "unknown"
                }
                Log.i("HARNESS", "$what: $answer")
            } catch (e: Exception) {
                Log.i("HARNESS", "$what: $e")
            } finally {
                pending.finish()
            }
        }
    }

    /** The alert part, or something that only says so where it is not built yet. */
    private fun stand(core: FbCoreApi): AlertPort = core.ports.alert ?: StandInAlert(core).also { core.ports.alert = it }
}
