package online.fambrella.wear

import android.app.ActivityOptions
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.util.Log
import online.fambrella.core.FbChannel
import online.fambrella.core.FbCoreApi

/** Opens something on the phone for somebody who asked for it on the watch. */
internal class Opener(private val context: Context, private val core: FbCoreApi) {
    enum class Opened {
        Now,

        /** Android opens nothing by itself on a phone that lies in a pocket. A notification waits for a tap. */
        OnTap,
        No,
    }

    /** [link] is a path of the app, `fambrella://…`, or `tel:` with a number, which only opens the dialler. */
    fun open(link: String): Opened {
        val number = if (link.startsWith(TEL)) link.removePrefix(TEL).takeWhile { it in NUMBER }.filter { it.isDigit() || it == '+' } else null
        val target = when {
            number != null -> if (number.isEmpty()) return Opened.No else dial(number)
            link.startsWith("/") || link.startsWith("fambrella:") -> core.openIntent(inFamily(link))
            else -> return Opened.No
        }
        if (core.appVisible.value && start(target)) return Opened.Now
        return if (offer(target, number)) Opened.OnTap else Opened.No
    }

    /** The server names the family in its links. The others are the watch's own, about the family that it shows. */
    private fun inFamily(link: String): String {
        val family = core.config.value?.summary?.familyId
        return if (family == null || '?' in link) link else "$link?family=$family"
    }

    private fun dial(number: String): PendingIntent = PendingIntent.getActivity(
        context, 0,
        Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun start(target: PendingIntent): Boolean = try {
        val options = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            @Suppress("DEPRECATION") // Its successors came with Android 16.
            ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED).toBundle()
        } else {
            null
        }
        target.send(context, 0, null, null, null, null, options)
        true
    } catch (e: PendingIntent.CanceledException) {
        Log.w("fb_wear", "not opened: ${e.javaClass.simpleName}")
        false
    }

    private fun offer(target: PendingIntent, number: String?): Boolean {
        val texts = core.localized(context)
        val who = number?.let { called -> core.config.value?.summary?.members?.firstOrNull { it.phone == called }?.name ?: called }
        val notification = core.notifier.builder(FbChannel.Safety)
            .setContentTitle(texts.getString(if (number != null) R.string.fb_wear_call else R.string.fb_wear_open))
            .setContentText(who ?: texts.getString(R.string.fb_wear_from_watch))
            .setContentIntent(target)
            .setAutoCancel(true)
            // The watch asked for it and does not have to show it.
            .setLocalOnly(true)
            .setTimeoutAfter(WAITS_MS)
            .build()
        return core.notifier.post(TAG, notification)
    }

    private companion object {
        const val TEL = "tel:"
        const val NUMBER = "0123456789+-(). "
        const val TAG = "wear:open"
        const val WAITS_MS = 2 * 60_000L
    }
}
