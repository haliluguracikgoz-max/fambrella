package online.fambrella.location

import online.fambrella.core.FbCoreApi

/** Everything of this plugin that lives as long as the process. */
internal object LocationPart {
    @Volatile
    private var worker: LocationWorker? = null

    /** Attaches the worker to the one service and offers positions to the other plugins. */
    @Synchronized
    fun start(core: FbCoreApi) {
        if (worker != null) return
        val created = LocationWorker(core)
        worker = created
        core.ports.location = created
        core.service.attach(created)
    }
}
