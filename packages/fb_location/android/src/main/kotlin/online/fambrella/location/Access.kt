package online.fambrella.location

import android.Manifest.permission.ACCESS_BACKGROUND_LOCATION
import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.buffer
import kotlinx.coroutines.flow.callbackFlow

/** What Android lets us do with the position at this moment. */
internal data class Access(
    val exactly: Boolean,
    val roughly: Boolean,
    /** Also while no screen of the app is open. */
    val always: Boolean,
    /** The switch for location in the quick settings. */
    val isOn: Boolean,
    /** Wi-Fi and masts may say where the phone is. Without that Google takes geofences but never hears of them again. */
    val hasNetwork: Boolean,
) {
    companion object {
        /** Looks now. */
        fun of(context: Context): Access {
            fun may(permission: String) =
                ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
            val exactly = may(ACCESS_FINE_LOCATION)
            val roughly = may(ACCESS_COARSE_LOCATION)
            val manager = context.getSystemService(LocationManager::class.java)
            return Access(
                exactly = exactly,
                roughly = roughly,
                // Before Android 10 there was only one permission for both.
                always = if (Build.VERSION.SDK_INT < 29) roughly else may(ACCESS_BACKGROUND_LOCATION),
                isOn = LocationManagerCompat.isLocationEnabled(manager),
                hasNetwork = manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER),
            )
        }
    }
}

/**
 * What Android tells everybody, for as long as somebody listens. Some of it comes from a part of Android that is an app of
 * its own: the lock screen, the telephone, Bluetooth. Android passes over a receiver that is closed to other apps then,
 * without a word, so it has to be [open][fromApps]. Only for what no ordinary app may send.
 */
internal fun Context.broadcasts(vararg actions: String, fromApps: Boolean = false): Flow<Intent> = callbackFlow {
    val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            trySend(intent)
        }
    }
    val filter = IntentFilter().apply { actions.forEach(::addAction) }
    val whom = if (fromApps) ContextCompat.RECEIVER_EXPORTED else ContextCompat.RECEIVER_NOT_EXPORTED
    ContextCompat.registerReceiver(this@broadcasts, receiver, filter, whom)
    awaitClose { unregisterReceiver(receiver) }
}.buffer(Channel.UNLIMITED)
