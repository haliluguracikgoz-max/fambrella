package online.fambrella.widget

import online.fambrella.core.FbCoreApi

/** Everything of this plugin that lives as long as the process. Skeleton: `n-widget` draws on every change. */
internal object WidgetPart {
    @Volatile
    var core: FbCoreApi? = null
        private set

    /** Remembers the core; the widgets are drawn from `core.config`. */
    fun start(core: FbCoreApi) {
        this.core = core
    }
}
