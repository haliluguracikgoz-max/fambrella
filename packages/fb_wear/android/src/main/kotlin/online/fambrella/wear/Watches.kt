package online.fambrella.wear

import android.content.Context
import android.net.Uri
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailabilityLight
import com.google.android.gms.tasks.Task
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.PutDataRequest
import com.google.android.gms.wearable.Wearable
import kotlin.coroutines.resume
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.watchlink.WatchLink

/** A watch with our app on it. */
internal data class Watch(val node: String, val inReach: Boolean)

/**
 * The way to the watches that are paired with this phone. Where there are none, or no Google services, everything here
 * answers that there are none. Nothing is ever thrown, and nothing takes long.
 */
internal interface Watches {
    /** Those with our app, also when they are out of reach. */
    suspend fun withApp(): List<Watch>

    /** Whether any watch is connected, with our app or without. */
    suspend fun anyConnected(): Boolean

    /** Hands over a message. False when the watch is out of reach. */
    suspend fun send(node: String, path: String, bytes: ByteArray): Boolean

    /** Leaves data for all watches. It reaches them later when they are away. */
    suspend fun put(path: String, bytes: ByteArray): Boolean

    /** The paths below [folder] where data of ours lies. */
    suspend fun paths(folder: String): List<String>

    suspend fun delete(path: String)
}

/** The Wear Data Layer of the Google services. */
internal class GoogleWatches(private val context: Context) : Watches {
    override suspend fun withApp(): List<Watch> {
        val capabilities = Wearable.getCapabilityClient(context)
        val all = ask { capabilities.getCapability(WatchLink.CAPABILITY_WATCH, CapabilityClient.FILTER_ALL) }?.nodes.orEmpty()
        if (all.isEmpty()) return emptyList()
        val reachable = ask { capabilities.getCapability(WatchLink.CAPABILITY_WATCH, CapabilityClient.FILTER_REACHABLE) }?.nodes.orEmpty().map { it.id }
        return all.map { Watch(it.id, it.id in reachable) }
    }

    override suspend fun anyConnected(): Boolean = !ask { Wearable.getNodeClient(context).connectedNodes }.isNullOrEmpty()

    override suspend fun send(node: String, path: String, bytes: ByteArray): Boolean =
        ask { Wearable.getMessageClient(context).sendMessage(node, path, bytes) } != null

    override suspend fun put(path: String, bytes: ByteArray): Boolean =
        // Without "urgent" it may arrive half an hour later.
        ask { Wearable.getDataClient(context).putDataItem(PutDataRequest.create(path).setData(bytes).setUrgent()) } != null

    override suspend fun paths(folder: String): List<String> {
        val items = ask { Wearable.getDataClient(context).getDataItems(uri("$folder/"), DataClient.FILTER_PREFIX) } ?: return emptyList()
        return try {
            items.mapNotNull { it.uri.path }.distinct()
        } finally {
            items.release()
        }
    }

    override suspend fun delete(path: String) {
        ask { Wearable.getDataClient(context).deleteDataItems(uri(path)) }
    }

    private fun uri(path: String): Uri = Uri.Builder().scheme(PutDataRequest.WEAR_URI_SCHEME).path(path).build()

    /** Google's answer, or null when there is none: no Google services, no watch, or too slow. */
    private suspend fun <T> ask(question: () -> Task<T>): T? {
        // Asked without them, Google's library puts up a notification that this app needs them. It does not.
        if (GoogleApiAvailabilityLight.getInstance().isGooglePlayServicesAvailable(context) != ConnectionResult.SUCCESS) return null
        return try {
            withTimeoutOrNull(PATIENCE_MS) {
                suspendCancellableCoroutine { waiting ->
                    question().addOnCompleteListener(Runnable::run) { waiting.resume(if (it.isSuccessful) it.result else null) }
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            null
        }
    }

    private companion object {
        const val PATIENCE_MS = 3_000L
    }
}
