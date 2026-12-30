package online.fambrella.alert.sos

import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.location.Location
import android.location.LocationManager
import android.os.CancellationSignal
import android.os.SystemClock
import androidx.core.location.LocationCompat
import androidx.core.location.LocationManagerCompat
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine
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

    /** Takes as long as Android needs, up to half a minute. */
    suspend fun current(): LocPoint? {
        val provider = PREFERRED.firstOrNull { it in providers } ?: return null
        return suspendCancellableCoroutine { result ->
            val stop = CancellationSignal()
            result.invokeOnCancellation { stop.cancel() }
            LocationManagerCompat.getCurrentLocation(manager, provider, stop, Runnable::run) { found ->
                if (result.isActive) result.resume(found?.toPoint())
            }
        }
    }

    private fun Location.toPoint() = LocPoint(
        // By its age, because the clock of the phone may be wrong.
        at = core.now().minusNanos((SystemClock.elapsedRealtimeNanos() - elapsedRealtimeNanos).coerceAtLeast(0)),
        lat = latitude, lng = longitude, accuracy = accuracy,
        speed = speed.takeIf { hasSpeed() }, heading = bearing.takeIf { hasBearing() }, altitude = altitude.takeIf { hasAltitude() },
        source = "sos", mock = LocationCompat.isMock(this),
    )

    private companion object {
        val PREFERRED = listOf("fused", LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
    }
}
