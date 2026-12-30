package online.fambrella.location

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingRequest
import com.google.android.gms.location.LocationServices
import com.google.android.gms.tasks.Task
import kotlin.coroutines.resume
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.suspendCancellableCoroutine

/**
 * Keeps the circles that Google Play services watch for us in step with what is wanted. They go on watching while this
 * app is not running and start it again when a circle is crossed ([FbFenceReceiver]). They forget everything when the
 * phone restarts or location is switched off.
 */
internal class FenceKeeper(
    private val context: Context,
    private val source: FixSource,
    private val note: (String) -> Unit,
) {
    private val client by lazy { LocationServices.getGeofencingClient(context) }

    /** What they watch now. Null: nobody knows, or they have forgotten everything. */
    @Volatile
    private var watched: Map<String, Fence>? = null
    private val forgotten = MutableStateFlow(0)
    private val _isWatching = MutableStateFlow(false)

    /** True while they watch everything they should. They refuse when location accuracy is switched off, for example. */
    val isWatching: StateFlow<Boolean> get() = _isWatching

    /** They have forgotten everything, so it has to be said again. */
    fun forget() {
        watched = null
        forgotten.update { it + 1 }
    }

    /** Does what [wanted] says, until it is cancelled. Null there means that they cannot watch at the moment. */
    suspend fun keep(wanted: Flow<List<Fence>?>) = combine(wanted, forgotten) { fences, _ -> fences }.collectLatest { fences ->
        if (fences == null) {
            watched = null
            _isWatching.value = false
            return@collectLatest
        }
        var pause = FIRST_PAUSE_MS
        while (!isInStep(fences).also { _isWatching.value = it }) {
            delay(pause)
            pause = (pause * 4).coerceAtMost(LONGEST_PAUSE_MS)
        }
    }

    /** Returns false when they refuse and it is worth trying again. */
    private suspend fun isInStep(fences: List<Fence>): Boolean {
        val before = watched
        // What nobody wants any more has to be gone. Otherwise new ones replace the old ones anyway.
        if (before == null && client.removeGeofences(callMe()).failure() != null && fences.isEmpty()) return false
        val wanted = fences.associateBy { it.id }
        val gone = before.orEmpty().keys - wanted.keys
        if (gone.isNotEmpty()) client.removeGeofences(gone.toList()).failure()?.let { return false }
        val new = fences.filter { !it.isLike(before?.get(it.id)) }
        if (new.isNotEmpty()) {
            add(new)?.let { why ->
                note("geofences refused: ${why.message}")
                watched = null
                return false
            }
            note("watches ${fences.count { it.isPlace }} places" + if (Fence.REST_ID in wanted) " and the resting place" else "")
        }
        watched = wanted
        if (gone.isNotEmpty() && wanted.isEmpty()) note("watches no places any more")
        return true
    }

    @SuppressLint("MissingPermission")
    private suspend fun add(fences: List<Fence>): Exception? {
        val circles = fences.map { fence ->
            val (lat, lng) = fence.centre
            val crossings = if (fence.isPlace) Geofence.GEOFENCE_TRANSITION_ENTER or Geofence.GEOFENCE_TRANSITION_EXIT
            else Geofence.GEOFENCE_TRANSITION_EXIT
            Geofence.Builder()
                .setRequestId(fence.id)
                .setCircularRegion(lat, lng, fence.radiusM)
                .setExpirationDuration(Geofence.NEVER_EXPIRE)
                .setNotificationResponsiveness(fence.withinMs)
                .setTransitionTypes(crossings)
                .build()
        }
        // Whoever is inside already has not just arrived.
        val request = GeofencingRequest.Builder().setInitialTrigger(0).addGeofences(circles).build()
        return try {
            client.addGeofences(request, callMe()).failure()
        } catch (e: SecurityException) {
            e
        }
    }

    /** Google fills in what has happened, so it has to be changeable. It can only ever reach our own receiver. */
    private fun callMe(): PendingIntent {
        val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
        val intent = Intent(context, FbFenceReceiver::class.java)
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or mutable)
    }

    private companion object {
        const val FIRST_PAUSE_MS = 30_000L
        const val LONGEST_PAUSE_MS = 30 * 60_000L
    }
}

/** Waits for the end and returns what went wrong, or null. */
private suspend fun Task<*>.failure(): Exception? = suspendCancellableCoroutine { waiting ->
    addOnCompleteListener({ it.run() }) { done -> waiting.resume(if (done.isSuccessful) null else done.exception) }
}
