package online.fambrella.location

import android.content.Context
import androidx.startup.Initializer
import online.fambrella.core.FbCore
import online.fambrella.core.FbCoreInitializer

/** Starts the location part together with the process: after boot, after a restart, without Flutter. */
class FbLocationInitializer : Initializer<Unit> {
    override fun create(context: Context) = LocationPart.start(FbCore.get(context))

    override fun dependencies(): List<Class<out Initializer<*>>> = listOf(FbCoreInitializer::class.java)
}
