package online.fambrella.location

import android.content.pm.ServiceInfo
import online.fambrella.core.ServiceWorker

/** Looks for positions in the one service of the app, for as long as somebody needs them. */
internal class LocationWorker(private val hub: Hub) : ServiceWorker {
    override val id = "location"
    override val wanted get() = hub.isWanted
    override val serviceTypes = ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
    override val status get() = hub.line
    override val link = "/sharing"

    override suspend fun run() {
        hub.isRunning.value = true
        try {
            Tracker(hub).run()
        } finally {
            hub.isRunning.value = false
        }
    }
}
