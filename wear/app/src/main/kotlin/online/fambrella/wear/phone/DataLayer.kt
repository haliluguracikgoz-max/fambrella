package online.fambrella.wear.phone

import android.content.Context
import android.net.Uri
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.tasks.Task
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.Node
import com.google.android.gms.wearable.PutDataRequest
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.WatchLink
import online.fambrella.wear.core.Phone

/** The real phone, through the Wear Data Layer. */
class DataLayer(context: Context) : PhoneLink {
    private val messages = Wearable.getMessageClient(context)
    private val capabilities = Wearable.getCapabilityClient(context)
    private val nodes = Wearable.getNodeClient(context)
    private val data = Wearable.getDataClient(context)

    override suspend fun phone(): Phone =
        when {
            node() != null -> Phone.CONNECTED
            nodes.connectedNodes.orNull().isNullOrEmpty() -> Phone.AWAY
            else -> Phone.NO_APP
        }

    override suspend fun summary(): Summary? {
        val anyNode = Uri.Builder().scheme(PutDataRequest.WEAR_URI_SCHEME).authority("*").path(WatchLink.SUMMARY).build()
        val items = data.getDataItems(anyNode).orNull() ?: return null
        return try {
            items.mapNotNull { item -> item.data?.let { WatchLink.decode<Summary>(it) } }.maxByOrNull { it.updatedAt }
        } finally {
            items.release()
        }
    }

    override suspend fun send(path: String, json: String): Boolean {
        val node = node() ?: return false
        return try {
            withTimeout(PATIENCE) { messages.sendMessage(node.id, path, json.encodeToByteArray()).await() }
            true
        } catch (_: TimeoutCancellationException) {
            true // Nobody knows. For an SOS "it may have left" is the safe answer.
        } catch (_: ApiException) {
            false
        }
    }

    /** The phone that runs Fambrella; the one nearby when there is a choice. */
    private suspend fun node(): Node? {
        val info = capabilities.getCapability(WatchLink.CAPABILITY_PHONE, CapabilityClient.FILTER_REACHABLE).orNull()
        return info?.nodes?.run { firstOrNull { it.isNearby } ?: firstOrNull() }
    }

    /** Google Play services can be missing, updating or stuck. Then there is simply no phone. */
    private suspend fun <T> Task<T>.orNull(): T? =
        try {
            withTimeout(PATIENCE) { await() }
        } catch (_: TimeoutCancellationException) {
            null
        } catch (_: ApiException) {
            null
        }

    private companion object {
        const val PATIENCE = 4_000L
    }
}
