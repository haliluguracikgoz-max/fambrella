package online.fambrella.alert

import android.content.Context
import androidx.startup.Initializer
import online.fambrella.core.FbCore
import online.fambrella.core.FbCoreInitializer

/** Starts the alert part together with the process: after boot, after a restart, without Flutter. */
class FbAlertInitializer : Initializer<Unit> {
    override fun create(context: Context) = AlertPart.start(FbCore.get(context))

    override fun dependencies(): List<Class<out Initializer<*>>> = listOf(FbCoreInitializer::class.java)
}
