package online.fambrella.widget

import android.content.Context
import online.fambrella.core.FbCoreApi

/** Everything of this plugin that lives as long as the process. */
internal object WidgetPart {
    private var home: HomeScreen? = null

    /** Before the first unlock the core starts its plugins itself, and afterwards Android may do it once more. */
    @Synchronized
    fun start(context: Context, core: FbCoreApi): HomeScreen = home ?: HomeScreen(context.applicationContext, core).also {
        home = it
        it.start()
    }
}
