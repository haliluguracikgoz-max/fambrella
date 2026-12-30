package online.fambrella.core.internal.notify

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import androidx.core.app.NotificationCompat
import online.fambrella.core.FbChannel
import online.fambrella.core.R
import online.fambrella.core.internal.service.ServiceHostImpl

/** The one permanent notification: whether this phone is connected, and what the workers are doing. */
internal class ServiceNotice(
    context: Context,
    private val notifier: NotifierImpl,
    private val channels: Channels,
    private val texts: () -> Context,
    private val open: (link: String) -> PendingIntent,
    private val gone: () -> PendingIntent,
) {
    /** How the connection looks. */
    enum class Mood { Connected, Connecting, Offline }

    /** Everything that can be seen. [link] is the screen behind it. */
    data class Look(val mood: Mood, val lines: List<String> = emptyList(), val link: String? = null)

    private val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private var look = Look(Mood.Connecting)
    private var shown: Look? = null
    private var wipedAway = false

    /**
     * Changes the notification when something in it is different. [visible] is false while the service does not run.
     * While it is [frozen] nothing changes, so that nobody who looks at the phone notices anything.
     */
    @Synchronized
    fun update(next: Look, visible: Boolean, frozen: Boolean) {
        if (frozen) return
        val worse = next.mood == Mood.Offline && look.mood != Mood.Offline
        look = next
        // Whoever has wiped it away does not want it back with every change, only when it matters.
        if (!visible || next == shown || (wipedAway && !worse)) return
        wipedAway = false
        runCatching { manager.notify(ServiceHostImpl.NOTIFICATION_ID, build()) }
    }

    /** The person has wiped it away, which Android allows from version 14 on. The service goes on. */
    @Synchronized
    fun onWipedAway() {
        wipedAway = true
    }

    /** Shows it again in another language. */
    @Synchronized
    fun refresh(visible: Boolean) {
        if (visible && !wipedAway) runCatching { manager.notify(ServiceHostImpl.NOTIFICATION_ID, build()) }
    }

    /** The notification as it is now. */
    @Synchronized
    fun build(): Notification {
        val now = look
        shown = now
        val t = texts()
        channels.ensureService(t)
        val title = when (now.mood) {
            Mood.Connected -> R.string.fb_core_service_connected
            Mood.Connecting -> R.string.fb_core_service_connecting
            Mood.Offline -> R.string.fb_core_service_offline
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
            .setContentIntent(open(now.link?.takeIf { now.mood == Mood.Connected } ?: "/protection"))
            .setDeleteIntent(gone())
            .setOngoing(true)
            .setSilent(true)
            .setLocalOnly(true)
            .setShowWhen(false)
            // It says nothing about anybody, but a lock screen should be calm.
            .setVisibility(NotificationCompat.VISIBILITY_SECRET)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_DEFERRED)
            .build()
    }
}
