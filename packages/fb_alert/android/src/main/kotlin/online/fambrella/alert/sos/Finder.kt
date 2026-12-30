package online.fambrella.alert.sos

import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.location.Location
import android.location.LocationManager
import android.location.LocationRequest
import android.os.Build
import android.os.CancellationSignal
import android.os.SystemClock
import androidx.core.location.LocationCompat
import androidx.core.location.LocationManagerCompat
import java.time.Duration
import kotlin.coroutines.resume
import kotlinx.coroutines.flow.channelFlow
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.core.FbCoreApi
import online.fambrella.core.LocPoint

/** Where this phone is, asked directly of Android. For when the location part has no answer: an SOS must not depend on it. */
@SuppressLint("MissingPermission")
internal class Finder(private val context: Context, private val core: FbCoreApi) {
    private val manager = context.getSystemService(LocationManager::class.java)

    private val providers: List<String>
        get() = if (listOf(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION).none { context.checkSelfPermission(it) == PERMISSION_GRANTED }) emptyList()
        else manager.getProviders(true)

    fun last(): LocPoint? =
        providers.mapNotNull { runCatching { manager.getLastKnownLocation(it) }.getOrNull() }.maxByOrNull { it.elapsedRealtimeNanos }?.toPoint()

    /**
     * Asks everything that knows places at the same time: indoors the satellites are silent, without internet the others
     * are. Returns as soon as one of them is exact, otherwise after [wait] with the best there is.
     */
    suspend fun current(wait: Duration): LocPoint? {
        val found = mutableListOf<LocPoint>()
        withTimeoutOrNull(wait.toMillis()) {
            channelFlow {
                // One that has just been switched off or refuses must not take the others with it.
                for (name in providers.filter { it in KNOWING }) launch { runCatching { ask(name) }.getOrNull()?.let { send(it) } }
            }.onEach(found::add).firstOrNull { it.accuracy <= EXACT_M }
        }
        return found.minByOrNull { it.accuracy }
    }

    private suspend fun ask(provider: String): LocPoint? = suspendCancellableCoroutine { result ->
        val stop = CancellationSignal()
        result.invokeOnCancellation { stop.cancel() }
        fun answer(found: Location?) {
            if (result.isActive) result.resume(found?.toPoint())
        }
        if (Build.VERSION.SDK_INT >= 31) {
            // Otherwise the fused provider spares the battery and does not even ask the satellites.
            val exact = LocationRequest.Builder(0).setQuality(LocationRequest.QUALITY_HIGH_ACCURACY).build()
            manager.getCurrentLocation(provider, exact, stop, Runnable::run, ::answer)
        } else {
            LocationManagerCompat.getCurrentLocation(manager, provider, stop, Runnable::run, ::answer)
        }
    }

    private fun Location.toPoint() = LocPoint(
        // By its age, because the clock of the phone may be wrong.
        at = core.now().minusNanos((SystemClock.elapsedRealtimeNanos() - elapsedRealtimeNanos).coerceAtLeast(0)),
        lat = latitude, lng = longitude, accuracy = accuracy,
        speed = speed.takeIf { hasSpeed() }, heading = bearing.takeIf { hasBearing() }, altitude = altitude.takeIf { hasAltitude() },
        source = "sos", mock = LocationCompat.isMock(this),
    )

    companion object {
        private val KNOWING = setOf("fused", LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)

        /** Exact enough to find somebody. */
        const val EXACT_M = 100f
    }
}
