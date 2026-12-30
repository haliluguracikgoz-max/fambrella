package online.fambrella.core.internal.net

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import online.fambrella.core.NetworkKind
import online.fambrella.core.internal.link.LinkMachine

/** Watches which network this app would use right now. */
internal class Networks(context: Context, private val changed: (LinkMachine.Net?) -> Unit) {
    private val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

    private var network: Network? = null
    private var kind: NetworkKind? = null
    private var blocked = false
    private var told: LinkMachine.Net? = null
    private var everTold = false

    /** Starts watching. Returns false when Android does not let us, then the connection just tries its luck. */
    fun start(): Boolean = runCatching { manager.registerDefaultNetworkCallback(callback) }.isSuccess

    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = update {
            this@Networks.network = network
            kind = null
            blocked = false
        }

        override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) = update {
            this@Networks.network = network
            kind = kindOf(capabilities)
        }

        override fun onLost(network: Network) = update {
            if (network == this@Networks.network) {
                this@Networks.network = null
                kind = null
            }
        }

        override fun onBlockedStatusChanged(network: Network, blocked: Boolean) = update {
            this@Networks.blocked = blocked
        }
    }

    @Synchronized
    private fun update(change: () -> Unit) {
        change()
        val current = network
        // The kind always follows right after a new network. Telling half of it would only cause a second attempt.
        if (current != null && kind == null) return
        val now = if (current == null || blocked) null else LinkMachine.Net(current.networkHandle, kind ?: NetworkKind.Other)
        if (everTold && now == told) return
        everTold = true
        told = now
        changed(now)
    }

    private fun kindOf(c: NetworkCapabilities): NetworkKind = when {
        c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> NetworkKind.Wifi
        c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> NetworkKind.Cellular
        else -> NetworkKind.Other
    }
}
