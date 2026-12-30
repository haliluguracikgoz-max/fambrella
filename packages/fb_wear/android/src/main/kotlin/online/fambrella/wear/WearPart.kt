package online.fambrella.wear

import online.fambrella.core.FbCoreApi

/**
 * Everything of this plugin that lives as long as the process. Skeleton: `n-widget` sends `core.config` as the data
 * item `/summary`, forwards `core.envelopes` to the watch and answers it from a `WearableListenerService`.
 */
internal object WearPart {
    @Volatile
    var core: FbCoreApi? = null
        private set

    /** Remembers the core. */
    fun start(core: FbCoreApi) {
        this.core = core
    }
}
