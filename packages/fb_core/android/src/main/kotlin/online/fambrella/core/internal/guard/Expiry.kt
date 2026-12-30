package online.fambrella.core.internal.guard

import android.content.Context
import android.os.Build
import androidx.core.content.PackageManagerCompat
import androidx.core.content.UnusedAppRestrictionsConstants

/**
 * Whether Android may put this app to sleep and take its permissions away because nobody has opened it for months.
 * That would silence exactly the phone of somebody who never opens the app.
 */
internal class Expiry(private val context: Context, private val changed: () -> Unit) {
    /** True when it may, false when the person has forbidden it, null when this phone does not do that or not yet known. */
    @Volatile
    var known: Boolean? = null
        private set

    /** Looks again. From Android 11 on the answer is there at once; before, Play services have to be asked. */
    fun ask() {
        if (Build.VERSION.SDK_INT >= 30) {
            known = runCatching { !context.packageManager.isAutoRevokeWhitelisted }.getOrNull()
            return
        }
        runCatching {
            val answer = PackageManagerCompat.getUnusedAppRestrictionsStatus(context)
            answer.addListener({ runCatching { take(answer.get()) } }, Runnable::run)
        }
    }

    private fun take(status: Int) {
        val now = when (status) {
            UnusedAppRestrictionsConstants.DISABLED -> false
            UnusedAppRestrictionsConstants.ERROR, UnusedAppRestrictionsConstants.FEATURE_NOT_AVAILABLE -> null
            else -> true
        }
        if (now == known) return
        known = now
        changed()
    }
}
