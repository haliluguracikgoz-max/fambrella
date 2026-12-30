package online.fambrella.wear

import android.util.Log
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.DeviceStorage

/** Writes something that only matters after a restart. What it is about has happened, and that is what counts. */
internal suspend fun DeviceStorage.keep(name: String, json: JsonObject) {
    try {
        write(name, json.toString().encodeToByteArray())
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        Log.w("fb_wear", "$name not kept: ${e.javaClass.simpleName}")
    }
}
