package online.fambrella.widget

import android.util.Log
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.DeviceStorage
import online.fambrella.core.Envelope
import online.fambrella.core.Face
import online.fambrella.core.FbCoreApi
import online.fambrella.core.bool
import online.fambrella.core.isSignedIn
import online.fambrella.core.objects
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import online.fambrella.core.time

/** An SOS of somebody else, as it came to this phone. */
internal data class Call(val sosId: String, val memberId: String?, val name: String, val face: Face, val startedAt: Instant?, val familyId: String?)

/**
 * The loud calls for help of others. The summary tells of them, but there is none while Fambrella is off on this phone,
 * and they reach it all the same.
 */
internal class Calls(private val core: FbCoreApi) {
    private val turn = Mutex()
    private var open: List<Envelope>? = null

    /** True when it has changed something. */
    suspend fun heard(envelope: Envelope): Boolean = turn.withLock {
        val id = envelope.data.text("sosId")?.takeIf { core.isSignedIn } ?: return false
        val others = open().filter { it.data.text("sosId") != id }
        val next = when (envelope.type) {
            START -> if (envelope.isLoud) others + envelope else others
            END -> others
            else -> return false
        }
        if (next == open) return false
        open = next
        write()
        return true
    }

    /** Those that are still running at the moment of [clock]. */
    suspend fun running(clock: Clockwork): List<Call> = turn.withLock { open() }.mapNotNull { envelope ->
        val began = envelope.data.time("startedAt") ?: envelope.at
        val name = envelope.data.text("name").orEmpty()
        Call(envelope.data.text("sosId")!!, envelope.memberId, name, envelope.notify?.face ?: Face(name, 0, null), began, envelope.familyId)
            .takeUnless { began != null && clock.past(began.plus(LONGEST)) }
    }

    suspend fun forget() = turn.withLock {
        open = emptyList()
        core.storage.delete(FILE)
    }

    private suspend fun open(): List<Envelope> = open ?: core.storage.read(FILE)?.decodeToString()?.let(::parseJsonObject)
        ?.objects("open").orEmpty().mapNotNull(Envelope::parse).also { open = it }

    private suspend fun write() = core.storage.keep(FILE, JsonObject(mapOf("open" to JsonArray(open.orEmpty().map { it.raw }))))

    private companion object {
        const val FILE = "widget"
        const val START = "sos.start"
        const val END = "sos.end"

        /** The server ends one that nobody ends. */
        val LONGEST: Duration = Duration.ofHours(12)

        /** What must not be heard must not be seen here either. */
        val Envelope.isLoud get() = data.text("kind") != "silent" && data.bool("quiet") != true
    }
}

/** Writes something that only matters after a restart, so nothing else may fail over it. */
private suspend fun DeviceStorage.keep(name: String, json: JsonObject) = try {
    write(name, json.toString().encodeToByteArray())
} catch (e: CancellationException) {
    throw e
} catch (e: Exception) {
    Log.w("fb_widget", "not kept: ${e.javaClass.simpleName}")
    Unit
}
