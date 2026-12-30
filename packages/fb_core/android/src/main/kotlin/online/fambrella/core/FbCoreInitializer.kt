package online.fambrella.core

import android.content.Context
import androidx.startup.Initializer

/** Starts the core together with the process: after boot, after a restart, without Flutter. */
class FbCoreInitializer : Initializer<FbCoreApi> {
    override fun create(context: Context): FbCoreApi = FbCore.get(context)

    override fun dependencies(): List<Class<out Initializer<*>>> = emptyList()
}
