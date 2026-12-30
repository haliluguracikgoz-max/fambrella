package online.fambrella.alert

import online.fambrella.core.FbCoreApi

/**
 * Everything of this plugin that lives as long as the process. Skeleton: `n-alert` registers the real handler, sets
 * `core.ports.alert` and attaches a worker that is wanted while a siren, an SOS or a countdown runs.
 */
internal object AlertPart {
    private var started = false

    /** Takes over the alert envelopes. */
    @Synchronized
    fun start(core: FbCoreApi) {
        if (started) return
        started = true
        // False means: not handled here, the core shows the plain notification.
        core.handle(AlertTypes.all) { false }
    }
}
