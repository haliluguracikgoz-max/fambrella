package online.fambrella.location

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationManager
import android.os.SystemClock
import androidx.core.location.LocationCompat
import androidx.core.location.LocationListenerCompat
import androidx.core.location.LocationManagerCompat
import androidx.core.location.LocationRequestCompat
import androidx.core.os.UserManagerCompat
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailabilityLight
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import java.util.concurrent.Executor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Where positions come from: Google Play services, which know best how to combine satellites, Wi-Fi and masts and share
 * one request among all apps; or Android itself on phones without them, and before the phone is unlocked for the first
 * time after a restart, when they are not ready yet.
 */
internal class FixSource(private val context: Context, private val note: (String) -> Unit) {
    /** Set when Google Play services are there but refuse to work. Until the process ends Android itself has to do. */
    @Volatile
    private var isGoogleBroken = false

    /** True when Google Play services can be asked, also for geofences. */
    val hasGoogle: Boolean
        get() = !isGoogleBroken && UserManagerCompat.isUserUnlocked(context) &&
            GoogleApiAvailabilityLight.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS

    /**
     * Asks for positions until the returned function is called. [onFix] comes on any thread. [onRefused] comes at most
     * once, when Android does not want to: a permission is gone, for example.
     */
    fun ask(ask: Ask, onFix: (Fix) -> Unit, onRefused: (String) -> Unit): () -> Unit {
        val isTold = AtomicBoolean()
        val refused = { e: Exception -> if (isTold.compareAndSet(false, true)) onRefused(e.javaClass.simpleName) }
        return try {
            if (hasGoogle) askGoogle(ask, onFix, refused) else askAndroid(ask, onFix)
        } catch (e: SecurityException) {
            refused(e)
            ({})
        }
    }

    /**
     * The best position that comes within [timeoutMs], at once when it is [good enough][isGood]. Null when there is none.
     */
    suspend fun best(timeoutMs: Long, isGood: (Fix) -> Boolean): Fix? {
        val found = Channel<Fix>(Channel.UNLIMITED)
        var best: Fix? = null
        val stop = ask(Ask(Effort.Precise, 1_000, SystemClock.elapsedRealtime() + timeoutMs), { found.trySend(it) }) { found.close() }
        try {
            withTimeoutOrNull(timeoutMs) {
                for (fix in found) {
                    if (best.let { it == null || fix.accuracy <= it.accuracy }) best = fix
                    if (isGood(fix)) break
                }
            }
        } finally {
            stop()
        }
        return best
    }

    @SuppressLint("MissingPermission")
    private fun askGoogle(ask: Ask, onFix: (Fix) -> Unit, onRefused: (Exception) -> Unit): () -> Unit {
        val client = LocationServices.getFusedLocationProviderClient(context)
        val priority = when (ask.effort) {
            Effort.Free -> Priority.PRIORITY_PASSIVE
            Effort.Balanced -> Priority.PRIORITY_BALANCED_POWER_ACCURACY
            Effort.Precise -> Priority.PRIORITY_HIGH_ACCURACY
        }
        val request = LocationRequest.Builder(priority, ask.everyMs)
            .setMinUpdateIntervalMillis(if (ask.effort == Effort.Free) ask.everyMs else ask.everyMs / 2)
            .setMaxUpdateAgeMillis(FRESH_MS)
            .apply { ask.left?.let { setDurationMillis(it) } }
            .build()
        val callback = object : LocationCallback() {
            override fun onLocationResult(result: LocationResult) = result.locations.forEach { onFix(it.toFix()) }
        }
        client.requestLocationUpdates(request, here, callback).addOnFailureListener(here) { e ->
            if (e !is SecurityException) {
                isGoogleBroken = true
                note("Google Play services do not work: ${e.javaClass.simpleName}")
            }
            onRefused(e)
        }
        return { client.removeLocationUpdates(callback) }
    }

    @SuppressLint("MissingPermission")
    private fun askAndroid(ask: Ask, onFix: (Fix) -> Unit): () -> Unit {
        val manager = context.getSystemService(LocationManager::class.java)
        val known = manager.allProviders
        val (gps, network) = LocationManager.GPS_PROVIDER to LocationManager.NETWORK_PROVIDER
        val providers = when (ask.effort) {
            Effort.Free -> listOf(LocationManager.PASSIVE_PROVIDER)
            // Without Google there is often nobody who knows where Wi-Fi networks are.
            Effort.Balanced -> listOf(if (network in known) network else gps)
            Effort.Precise -> listOf(gps, network)
        }.filter { it in known }
        val request = LocationRequestCompat.Builder(ask.everyMs)
            .setMinUpdateIntervalMillis(ask.everyMs / 2)
            .setQuality(
                when (ask.effort) {
                    Effort.Precise -> LocationRequestCompat.QUALITY_HIGH_ACCURACY
                    else -> LocationRequestCompat.QUALITY_BALANCED_POWER_ACCURACY
                },
            )
            .apply { ask.left?.let { setDurationMillis(it) } }
            .build()
        val listener = LocationListenerCompat { onFix(it.toFix()) }
        for (provider in providers) {
            LocationManagerCompat.requestLocationUpdates(manager, provider, request, here, listener)
        }
        // The manager itself does not know the listener on older Androids: it was wrapped.
        return { LocationManagerCompat.removeUpdates(manager, listener) }
    }

    /** How long the request may last, or null when it goes on until it is taken back. */
    private val Ask.left: Long? get() = until?.let { (it - SystemClock.elapsedRealtime()).coerceAtLeast(1_000) }

    private companion object {
        /** An older one says nothing about now. */
        const val FRESH_MS = 5_000L

        /** Answers are only handed on, so any thread will do. */
        val here = Executor { it.run() }
    }
}

/** A position from Android in the form all rules here work with. */
internal fun Location.toFix() = Fix(
    at = TimeUnit.NANOSECONDS.toMillis(elapsedRealtimeNanos),
    spot = Spot(latitude, longitude),
    // Without a word about the error it is not to be trusted much.
    accuracy = if (hasAccuracy() && accuracy > 0) accuracy else 100f,
    // Wi-Fi positions sometimes claim a speed of exactly nothing. Nobody has measured that.
    speed = speed.takeIf { hasSpeed() && (it > 0 || hasSpeedAccuracy()) },
    speedAccuracy = if (hasSpeedAccuracy()) speedAccuracyMetersPerSecond else null,
    heading = if (hasBearing()) bearing else null,
    altitude = if (hasAltitude()) altitude else null,
    mock = LocationCompat.isMock(this),
)
