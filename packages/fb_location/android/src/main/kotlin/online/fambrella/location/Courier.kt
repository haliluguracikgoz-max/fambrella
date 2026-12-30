package online.fambrella.location

import android.os.SystemClock
import java.time.Instant
import kotlin.math.pow
import kotlin.math.roundToLong
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.FbCoreApi
import online.fambrella.core.HttpResult
import online.fambrella.core.LocPoint
import online.fambrella.core.objects
import online.fambrella.core.parseJsonObject
import online.fambrella.core.toJson

/**
 * Brings positions to the server, and behind them what Google has seen at the edges of places.
 *
 * It keeps the order of time: the server reads a way only forwards, so whatever comes after something newer is not
 * looked at any more. It lives as long as the process and not only while positions are looked for: what was recorded
 * without internet arrives also when sharing has ended meanwhile.
 *
 * What waits lies in memory and, when it waits for longer, encrypted on disk. A process that ends without a word costs
 * at most the last [SAVE_MS].
 */
internal class Courier(
    private val core: FbCoreApi,
    private val isWatched: StateFlow<Boolean>,
    private val elapsed: () -> Long = SystemClock::elapsedRealtime,
) {
    private val inbox = Inbox<(Long) -> Unit>(core.storage.context, "positions", elapsed)
    private val dispatch = Dispatch()

    // Only touched by [work].
    private var points = TrackBuffer()
    private var arePointsOnDisk = false
    private var savedAt = 0L
    private val crossings = ArrayList<JsonObject>()
    private var crossingsOnDisk = 0
    private val untilDone = ArrayList<CompletableDeferred<Unit>>()
    private val untilSent = ArrayList<CompletableDeferred<Unit>>()

    /** Starts to work. Call it once, when the core is ready. */
    fun start() {
        core.scope.launch { work() }
        core.scope.launch {
            // The server was heard, so the radio is awake: whatever waits can come along.
            core.link.map { it.connected to it.heardAt }.distinctUntilChanged().collect { (isConnected, _) ->
                if (isConnected) inbox.put { dispatch.onChance() }
            }
        }
        // Somebody watches, or stops: then the next word is due at another time. Or nothing may leave the phone any more.
        core.scope.launch { merge(isWatched, core.paused, core.session, core.config).collect { inbox.put {} } }
    }

    /** Takes a position to the server; when somebody waits for it, at once. */
    fun take(point: LocPoint, urgent: Boolean) = inbox.put { now ->
        if (points.add(point)) dispatch.onKept(now, urgent) else if (urgent) dispatch.onHurry()
    }

    /**
     * Takes along that edges of places were crossed, as events of `/device/geofence`. Returns when they cannot get lost
     * any more.
     */
    suspend fun take(crossed: List<JsonObject>) = done(untilDone) {
        crossings += crossed
        dispatch.onHurry()
    }

    /** Sends whatever waits. */
    fun hurry() = inbox.put { dispatch.onHurry() }

    /**
     * Sends everything that waits. Returns when the server has it, or when it does not answer. Call it before anything
     * that says how it is now, because the server takes what it hears last for the present.
     */
    suspend fun flush() = done(untilSent) { dispatch.onChance() }

    /** Puts what waits on the disk, because nobody knows how long this process will live. */
    suspend fun store() = done(untilDone) { savedAt = NEVER }

    /** Forgets everything, because somebody else may sign in. */
    suspend fun clear() = done(untilDone) { forget() }

    private fun forget() {
        points.clear()
        crossings.clear()
        dispatch.onForgotten()
    }

    private suspend fun done(waiting: MutableList<CompletableDeferred<Unit>>, event: (Long) -> Unit) {
        val done = CompletableDeferred<Unit>()
        inbox.put { now ->
            event(now)
            waiting += done
        }
        done.await()
    }

    private suspend fun work() {
        load()
        while (true) {
            val event = inbox.next(if (isSilent()) null else dispatch.dueAt(isWatched.value))
            if (event == null) send() else event(elapsed())
            if (isOver()) forget()
            if (points.size == 0) passOn()
            save()
            untilDone.finish()
            if (points.size == 0 || !dispatch.isAnswered || isSilent()) untilSent.finish()
        }
    }

    private fun MutableList<CompletableDeferred<Unit>>.finish() {
        forEach { it.complete(Unit) }
        clear()
    }

    private fun isSilent() = core.paused.value || core.session.value == null || isOver()

    /** The licence has ended. From then on no position leaves the phone, except for an own SOS. */
    private fun isOver() = core.config.value?.off == true && core.ports.alert?.sos?.value == null

    private suspend fun send() {
        val batch = points.next(core.now(), newestFirst = core.ports.alert?.sos?.value != null)
        inbox.stayAwake(Inbox.LONGEST_MS)
        val body = buildJsonObject {
            put("points", JsonArray(batch.map { it.toJson() }))
            put("battery", core.device.battery().toJson())
        }
        val result = core.http.post("/device/locations", body)
        // Only the server itself can say that it does not want these positions, and then it always will.
        val isUnwanted = result is HttpResult.Refused && result.error != null &&
            result.code in 400..499 && result.code !in setOf(401, 408, 429)
        if (result.ok || isUnwanted) {
            points.remove(batch)
            dispatch.onSent(elapsed(), left = points.size > 0)
        } else {
            dispatch.onFailed(elapsed())
        }
    }

    /** Every position from before them has arrived. From here on the queue of the core sees to them. */
    private suspend fun passOn() {
        if (crossings.isEmpty() || isSilent()) return
        for (some in crossings.chunked(MOST_CROSSINGS)) {
            core.queue.enqueue("/device/geofence", eventsOf(some), "geofence").stored()
        }
        crossings.clear()
    }

    private fun eventsOf(some: List<JsonObject>) = buildJsonObject { put("events", JsonArray(some)) }

    private suspend fun load() {
        points = TrackBuffer.read(core.storage.read(POINTS))
        crossings += core.storage.read(CROSSINGS)?.let { parseJsonObject(it.decodeToString()) }?.objects("events").orEmpty()
        arePointsOnDisk = points.size > 0
        crossingsOnDisk = crossings.size
        if (arePointsOnDisk) dispatch.onKept(elapsed(), urgent = true)
    }

    /** What waits for longer than a moment has to survive the end of the process. */
    private suspend fun save() {
        if (crossings.size != crossingsOnDisk) {
            crossingsOnDisk = crossings.size
            // There are only a few of them, and nothing would bring them back.
            if (crossings.isEmpty()) core.storage.delete(CROSSINGS)
            else core.storage.tryWrite(CROSSINGS, eventsOf(crossings).toString().encodeToByteArray())
        }
        val now = elapsed()
        if (points.size == 0) {
            if (arePointsOnDisk) core.storage.delete(POINTS)
            arePointsOnDisk = false
            savedAt = now
        } else if (now - savedAt >= SAVE_MS) {
            core.storage.tryWrite(POINTS, points.toBytes())
            arePointsOnDisk = true
            savedAt = now
        }
    }

    private companion object {
        const val POINTS = "location.waiting"
        const val CROSSINGS = "location.crossings"
        const val SAVE_MS = 60_000L
        const val NEVER = Long.MIN_VALUE / 2

        /** What the server takes at once. */
        const val MOST_CROSSINGS = 100
    }
}

/** A position for the server: with the time on its clock, and without digits that mean nothing. */
internal fun Fix.toPoint(motion: Motion, source: Source, now: Instant, elapsedMs: Long) = LocPoint(
    at = now.minusMillis(elapsedMs - at),
    lat = spot.lat.rounded(6),
    lng = spot.lng.rounded(6),
    accuracy = accuracy.rounded(),
    speed = speed?.rounded(),
    heading = heading?.rounded(),
    altitude = altitude?.rounded(1),
    motion = motion.id,
    source = source.id,
    mock = mock,
)

private fun Double.rounded(digits: Int): Double = 10.0.pow(digits).let { (this * it).roundToLong() / it }
private fun Float.rounded(): Float = Math.round(this * 10) / 10f
