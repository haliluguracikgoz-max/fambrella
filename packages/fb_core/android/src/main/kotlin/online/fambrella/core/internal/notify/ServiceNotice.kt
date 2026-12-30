package online.fambrella.core.internal.notify

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import androidx.core.app.NotificationCompat
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.FbChannel
import online.fambrella.core.R
import online.fambrella.core.bool
import online.fambrella.core.internal.service.ServiceHostImpl
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import online.fambrella.core.texts

/**
 * The one permanent notification: whether this phone is connected, and what the workers are doing. It always begins
 * with what it showed last, so that nobody can see in it that the app was restarted, or that a silent SOS has just
 * interrupted a pause.
 */
internal class ServiceNotice(
    context: Context,
    private val notifier: NotifierImpl,
    private val channels: Channels,
    private val texts: () -> Context,
    private val open: (link: String) -> PendingIntent,
    private val memory: Memory,
    private val lockScreen: LockScreen,
) {
    /** How the connection looks. [Leaving]: the person has signed out, and nothing else is to be seen. */
    enum class Mood { Connected, Connecting, Offline, Leaving }

    /** Everything that can be seen. [link] is the screen behind it. */
    data class Look(
        val mood: Mood,
        val lines: List<String> = emptyList(),
        val link: String? = null,
        /** Fambrella is off on this phone, see [online.fambrella.core.DeviceConfig.off]. */
        val off: Boolean = false,
    ) {
        /** As text, for the next start. */
        fun write(): String = buildJsonObject {
            put("mood", mood.name)
            put("lines", JsonArray(lines.map(::JsonPrimitive)))
            put("link", link)
            put("off", off)
        }.toString()

        companion object {
            /** Reads what [write] has written, or null. */
            fun read(text: String?): Look? {
                val json = text?.let(::parseJsonObject) ?: return null
                val mood = Mood.entries.firstOrNull { it.name == json.text("mood") } ?: return null
                return Look(mood, json.texts("lines"), json.text("link"), json.bool("off") ?: false)
            }
        }
    }

    /** Where the last [Look] is kept. */
    interface Memory {
        var look: String?
    }

    private val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private var look = Look.read(memory.look) ?: Look(Mood.Connecting)
    private var shown: Look? = null

    /**
     * Changes the notification when something in it is different. From Android 14 on the person can wipe it away; it is
     * back with the next change, not at once. [visible] is false while the service does not run: it starts again with
     * what it showed before. While it is [frozen] nothing changes, so that nobody who looks at the phone notices
     * anything.
     */
    @Synchronized
    fun update(next: Look, visible: Boolean, frozen: Boolean) {
        if (frozen || !visible) return
        look = next
        if (next != shown) refresh(visible = true)
    }

    /** Shows it again, for example in another language. */
    @Synchronized
    fun refresh(visible: Boolean) {
        if (visible) runCatching { manager.notify(ServiceHostImpl.NOTIFICATION_ID, build()) }
    }

    companion object {
        /** Who may read it on the lock screen. It names nobody, see also [LockScreen]. */
        fun visibility(look: Look, keepsAway: Boolean): Int =
            if (keepsAway || look.mood == Mood.Leaving) NotificationCompat.VISIBILITY_SECRET else NotificationCompat.VISIBILITY_PUBLIC
    }

    private fun page(now: Look): String = when {
        now.mood == Mood.Leaving -> "/home"
        now.off -> "/licence"
        else -> now.link?.takeIf { now.mood == Mood.Connected } ?: "/protection"
    }

    /** Forgets what it showed, for sign-out. */
    @Synchronized
    fun forget() {
        look = Look(Mood.Connecting)
        shown = null
        memory.look = null
    }

    /** The notification as it is now. */
    @Synchronized
    fun build(): Notification {
        val now = look
        if (now != shown) memory.look = now.write()
        shown = now
        val t = texts()
        channels.ensureService(t)
        val title = if (now.off && now.mood != Mood.Leaving) R.string.fb_core_service_off else when (now.mood) {
            Mood.Connected -> R.string.fb_core_service_connected
            Mood.Connecting -> R.string.fb_core_service_connecting
            Mood.Offline -> R.string.fb_core_service_offline
            Mood.Leaving -> R.string.fb_core_service_leaving
        }
        val text = when {
            now.mood == Mood.Offline -> t.getString(R.string.fb_core_service_offline_text)
            now.lines.isNotEmpty() -> now.lines.joinToString("\n")
            now.mood == Mood.Connected -> t.getString(R.string.fb_core_service_connected_text)
            else -> null
        }
        return notifier.builder(FbChannel.Service)
            .setContentTitle(t.getString(title))
            .setContentText(text?.substringBefore('\n'))
            .setStyle(text?.let { NotificationCompat.BigTextStyle().bigText(it) })
            .setContentIntent(open(page(now)))
            .setOngoing(true)
            .setSilent(true)
            .setLocalOnly(true)
            .setShowWhen(false)
            .setVisibility(visibility(now, lockScreen.keepsAway))
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_DEFERRED)
            .build()
    }
}
