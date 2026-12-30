package online.fambrella.wear

import android.util.Log
import java.time.Duration
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.FbCoreApi
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.core.bool
import online.fambrella.core.objects
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import online.fambrella.core.time
import online.fambrella.core.toIso

/**
 * The calls for help from the watch. It repeats one until it has our answer, which may be hours later and after a
 * restart. So everything it has asked for is remembered: a call that is over must not start again.
 */
internal class WatchSos(private val core: FbCoreApi) {
    /** The SOS the watch calls [id]. The phone may know it by another name, because there is never more than one. */
    private data class Call(val id: String, val phoneId: String, val loud: Boolean, val at: Instant)

    private val turn = Mutex()
    private var calls: List<Call>? = null

    /** Starts it, or makes the silent one loud. False when this app cannot call for help. */
    suspend fun start(id: String, kind: SosKind, at: Instant?): Boolean = turn.withLock {
        val alert = core.ports.alert ?: return false
        val known = calls().find { it.id == id }
        val loud = kind != SosKind.Silent
        if (known != null && (known.loud || !loud)) return true
        val name = when {
            known == null -> id
            alert.sos.value?.id == known.phoneId -> known.phoneId
            // The silent one is over. Whoever presses SOS now needs help now, and the server has closed the old one.
            else -> UUID.randomUUID().toString()
        }
        remember(Call(id, alert.startSos(kind, id = name, at = at), loud, core.now()))
        true
    }

    /** Ends it. One that has never been here is only told to the server, and does not start when it comes after all. */
    suspend fun end(id: String, reason: SosEnd): Boolean = turn.withLock {
        val alert = core.ports.alert ?: return false
        val known = calls().find { it.id == id }
        alert.endSos(known?.phoneId ?: id, reason)
        if (known == null) remember(Call(id, id, loud = true, core.now()))
        true
    }

    suspend fun forget() = turn.withLock {
        calls = emptyList()
        core.storage.delete(FILE)
    }

    /** Nobody waits for help because of a slow file: at worst a call that is over starts once more. */
    private suspend fun calls(): List<Call> =
        calls ?: withTimeoutOrNull(PATIENCE_MS) { read() }?.also { calls = it } ?: emptyList()

    private suspend fun read(): List<Call> {
        val file = core.storage.read(FILE)?.decodeToString() ?: return emptyList()
        return parseJsonObject(file)?.objects("calls").orEmpty().mapNotNull {
            Call(it.text("id") ?: return@mapNotNull null, it.text("phoneId") ?: return@mapNotNull null, it.bool("loud") ?: true, it.time("at") ?: Instant.EPOCH)
        }
    }

    private suspend fun remember(call: Call) {
        val oldest = core.now().minus(MEMORY)
        val next = calls().filter { it.id != call.id && it.at > oldest } + call
        calls = next
        val json = buildJsonObject {
            put("calls", JsonArray(next.map {
                buildJsonObject {
                    put("id", it.id)
                    put("phoneId", it.phoneId)
                    put("loud", it.loud)
                    put("at", it.at.toIso())
                }
            }))
        }
        try {
            core.storage.write(FILE, json.toString().encodeToByteArray())
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // The call is out, and that is what counts.
            Log.w("fb_wear", "SOS not kept: ${e.javaClass.simpleName}")
        }
    }

    private companion object {
        const val FILE = "wear-sos"
        const val PATIENCE_MS = 1_000L

        /** The watch gives up after a day. */
        val MEMORY: Duration = Duration.ofHours(48)
    }
}
