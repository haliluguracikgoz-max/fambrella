package online.fambrella.widget

import android.content.Context
import androidx.startup.Initializer
import online.fambrella.core.FbCore
import online.fambrella.core.FbCoreInitializer

/** Starts the widget part together with the process, so that widgets follow every new configuration. */
class FbWidgetInitializer : Initializer<Unit> {
    override fun create(context: Context) {
        WidgetPart.start(context, FbCore.get(context))
    }

    override fun dependencies(): List<Class<out Initializer<*>>> = listOf(FbCoreInitializer::class.java)
}
