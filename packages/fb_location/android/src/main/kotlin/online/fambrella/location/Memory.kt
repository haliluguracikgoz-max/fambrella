package online.fambrella.location

import android.os.SystemClock
import android.util.Log
import java.time.Duration
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.DeviceStorage
import online.fambrella.core.FbCoreApi
import online.fambrella.core.LocPoint
import online.fambrella.core.bool
import online.fambrella.core.obj
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import online.fambrella.core.time
import online.fambrella.core.toIso

/** What has to survive a restart of the process or of the phone: the last position, and the line that was shown. */
internal class Memory(private val core: FbCoreApi) {
    /** The last position, and since when the phone rests there. Null while it is on its way. */
    class Place(val point: LocPoint, val rest: Rest?)

    private val lock = Mutex()

    /** Remembers the newest position. */
    suspend fun keepPlace(point: LocPoint, rest: Rest?) = lock.withLock {
        val since = rest?.let { core.now().minusMillis(SystemClock.elapsedRealtime() - it.since) }
        val json = buildJsonObject {
            put("point", point.toJson())
            put("rests", rest != null)
            put("since", since?.toIso())
        }
        core.storage.tryWrite(PLACE, json.toString().encodeToByteArray())
    }

    /** What [keepPlace] has kept, counted in the time since this start of the phone. */
    suspend fun place(): Place? {
        val json = core.storage.read(PLACE)?.let { parseJsonObject(it.decodeToString()) } ?: return null
        val point = LocPoint.parse(json.obj("point")) ?: return null
        val now = core.now()
        val elapsed = SystemClock.elapsedRealtime()
        val at = elapsed - Duration.between(point.at, now).toMillis()
        val since = json.time("since")?.let { elapsed - Duration.between(it, now).toMillis() } ?: at
        val fix = Fix(at, Spot(point.lat, point.lng), point.accuracy)
        return Place(point, Rest(fix, since, isSure = false).takeIf { json.bool("rests") == true })
    }

    /** Remembers the line in the ongoing notification. */
    suspend fun keepLine(line: String?) = lock.withLock {
        core.storage.tryWrite(LINE, buildJsonObject { put("line", line) }.toString().encodeToByteArray())
    }

    /** What [keepLine] has kept. */
    suspend fun line(): String? = core.storage.read(LINE)?.let { parseJsonObject(it.decodeToString()) }?.text("line")

    /** Forgets everything, because somebody else may sign in. */
    suspend fun clear() = lock.withLock {
        core.storage.delete(PLACE)
        core.storage.delete(LINE)
    }

    private companion object {
        const val PLACE = "location.place"
        const val LINE = "location.line"
    }
}

/** Writes a file if that is possible. A full disk must not stop anybody from looking for positions. */
internal suspend fun DeviceStorage.tryWrite(name: String, bytes: ByteArray) {
    try {
        write(name, bytes)
    } catch (e: Exception) {
        currentCoroutineContext().ensureActive()
        Log.w("fb_location", "not written: ${e.javaClass.simpleName}")
    }
}
