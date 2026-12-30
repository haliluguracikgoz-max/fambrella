package online.fambrella.wear

import android.content.Context
import androidx.startup.Initializer
import online.fambrella.core.FbCore
import online.fambrella.core.FbCoreInitializer

/** Starts the phone side of the watch link together with the process. */
class FbWearInitializer : Initializer<Unit> {
    override fun create(context: Context) {
        WearPart.start(context, FbCore.get(context))
    }

    override fun dependencies(): List<Class<out Initializer<*>>> = listOf(FbCoreInitializer::class.java)
}
