package online.fambrella.core

import android.content.Context
import online.fambrella.core.internal.CoreImpl

/** The way to the native core. Safe from any thread, needs no Flutter engine. */
object FbCore {
    @Volatile
    private var instance: CoreImpl? = null

    /** The one core of this process. The first call starts it; it reads its state in the background. */
    fun get(context: Context): FbCoreApi = impl(context)

    /** A context whose texts are in the language chosen in the app. */
    fun localized(context: Context): Context = impl(context).localized(context)

    internal fun impl(context: Context): CoreImpl =
        instance ?: synchronized(this) {
            instance ?: CoreImpl(context.applicationContext ?: context).also {
                instance = it
                it.start()
            }
        }
}
