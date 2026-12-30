package online.fambrella.location

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingEvent
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.core.FbCore

/**
 * Google Play services saw the phone cross a circle, or can no longer watch. Often this app was not running, and then
 * this is what brings the whole service back.
 */
class FbFenceReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val core = FbCore.get(context)
        core.service.wake("geofence")
        val event = GeofencingEvent.fromIntent(intent) ?: return
        val work = core.scope.launch {
            core.awaitReady()
            val hub = LocationPart.hub(context)
            if (event.hasError()) return@launch hub.onFencesLost()
            hub.onCrossed(
                ids = event.triggeringGeofences.orEmpty().map { it.requestId },
                isArrival = event.geofenceTransition == Geofence.GEOFENCE_TRANSITION_ENTER,
                seen = event.triggeringLocation?.toFix(),
            )
        }
        // Until this is finished Android lets the phone neither sleep nor end the process, but it waits only for so long.
        val pending = goAsync()
        core.scope.launch {
            withTimeoutOrNull(ANDROID_WAITS_MS) { work.join() }
            pending.finish()
        }
    }

    private companion object {
        const val ANDROID_WAITS_MS = 9_000L
    }
}
