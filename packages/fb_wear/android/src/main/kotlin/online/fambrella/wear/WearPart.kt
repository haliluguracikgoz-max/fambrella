package online.fambrella.wear

import android.content.Context
import android.os.PowerManager
import kotlinx.coroutines.Dispatchers
import online.fambrella.core.FbCoreApi

/** Everything of this plugin that lives as long as the process. */
internal object WearPart {
    private var phone: WatchPhone? = null

    /** Before the first unlock the core starts its plugins itself, and afterwards Android may do it once more. */
    @Synchronized
    fun start(context: Context, core: FbCoreApi): WatchPhone = phone ?: run {
        val app = context.applicationContext
        val power = app.getSystemService(PowerManager::class.java)
        WatchPhone(app, core, GoogleWatches(app), WatchClock(core), BuildConfig.HEALTH, Dispatchers.Default.limitedParallelism(1)) { work ->
            val lock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fambrella:watch")
            lock.acquire(LONGEST_MS)
            try {
                work()
            } finally {
                // It may have run out by itself.
                if (lock.isHeld) lock.release()
            }
        }.also {
            phone = it
            it.start()
        }
    }

    /** The watch has given up long before. */
    private const val LONGEST_MS = 15_000L
}
