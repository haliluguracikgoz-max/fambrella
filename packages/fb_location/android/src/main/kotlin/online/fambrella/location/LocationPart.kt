package online.fambrella.location

import android.content.Context
import online.fambrella.core.FbCore

/** The one [Hub] of this process. */
internal object LocationPart {
    @Volatile
    private var hub: Hub? = null

    /** Returns it, and at the first call starts everything this plugin does. */
    fun hub(context: Context): Hub = hub ?: synchronized(this) {
        hub ?: start(context)
    }

    private fun start(context: Context): Hub {
        val core = FbCore.get(context)
        val created = Hub(core)
        hub = created
        core.ports.location = created
        created.start()
        core.service.attach(LocationWorker(created))
        core.service.attach(LifeWorker(core, created))
        return created
    }
}
