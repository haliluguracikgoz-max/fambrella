package online.fambrella.core.internal.notify

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.os.Bundle
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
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
 * with what it showed last, so that nobody can see in it that the app was restarted. When a silent SOS has interrupted a
 * pause it cannot be avoided, and says that the protection is off, like everything else on this phone.
 */
internal class ServiceNotice(
    context: Context,
    private val scope: CoroutineScope,
    private val notifier: NotifierImpl,
    private val channels: Channels,
    private val texts: () -> Context,
    private val open: (link: String) -> PendingIntent,
    private val memory: Memory,
    private val lockScreen: LockScreen,
    /** Whether everything on this phone looks stopped, right from the first moment of the process. */
    private val isStopped: () -> Boolean,
) {
    /** How the connection looks. [Leaving]: the person has signed out, and nothing else is to be seen. */
    enum class Mood { Connected, Connecting, Offline, Leaving, Stopped }

    /** Everything that can be seen. [link] is the screen behind it. */
    data class Look(
        val mood: Mood,
        val lines: List<String> = emptyList(),
        val link: String? = null,
        /** Fambrella is off on this phone, see [online.fambrella.core.DeviceConfig.off]. */
        val off: Boolean = false,
        /**
         * The person has put the health card on the lock screen. Android writes out one thing there, and whatever has
         * changed last goes before the card: without this, a phone that is found where there is no network says "No
         * connection" to whoever looks for the blood group.
         */
        val healthCard: Boolean = false,
    ) {
        /** As text, for the next start. */
        fun write(): String = buildJsonObject {
            put("mood", mood.name)
            put("lines", JsonArray(lines.map(::JsonPrimitive)))
            put("link", link)
            put("off", off)
            put("healthCard", healthCard)
        }.toString()

        companion object {
            /** Reads what [write] has written, or null. */
            fun read(text: String?): Look? {
                val json = text?.let(::parseJsonObject) ?: return null
                val mood = Mood.entries.firstOrNull { it.name == json.text("mood") } ?: return null
                return Look(mood, json.texts("lines"), json.text("link"), json.bool("off") ?: false, json.bool("healthCard") ?: false)
            }
        }
    }

    /** Where the last [Look] is kept. */
    interface Memory {
        var look: String?
    }

    private val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private var look = first(memory)
    private val current: Look get() = if (isStopped()) Look(Mood.Stopped, off = look.off) else look
    private var shown: Look? = null
    private var isFrozen = false
    private var isHidden = false

    /** When it was changed last. The notification carries it, so that one can see which of them Android shows. */
    private var stamp = 0L
    private var check: Job? = null

    /**
     * Changes the notification when something in it is different. From Android 14 on the person can wipe it away; it is
     * back with the next change, not at once. [next] is null when there is nothing to say yet. [visible] is false while the service does not run: it starts again with
     * what it showed before. While it is [frozen] nothing changes, so that nobody who looks at the phone notices
     * anything, except when somebody stops or starts the protection: that would be noticed if it did not show.
     */
    @Synchronized
    fun update(next: Look?, visible: Boolean, frozen: Boolean) {
        if (frozen && !isFrozen) check?.cancel()
        isFrozen = frozen
        if (!visible) return hide()
        isHidden = false
        if (next != null && !frozen) look = next else if (shown == null) return
        if (current != shown) refresh(visible = true)
    }

    /**
     * Android takes it away together with the service. Whatever changed in that very moment has put it back, as an
     * ordinary notification that nobody would ever remove.
     */
    @Synchronized
    fun hide() {
        if (isHidden) return
        isHidden = true
        check?.cancel()
        manager.cancel(ServiceHostImpl.NOTIFICATION_ID)
    }

    /** Shows it again, for example in another language. */
    @Synchronized
    fun refresh(visible: Boolean) {
        if (!visible) return
        stamp = System.currentTimeMillis()
        show()
        // Android drops changes that come too fast, without a word, and the start of the service brings several.
        check?.cancel()
        check = scope.launch {
            repeat(TRIES) {
                delay(Tray.SETTLE_MS)
                if (!showWhenBehind()) return@launch
            }
        }
    }

    private fun show() {
        runCatching { manager.notify(ServiceHostImpl.NOTIFICATION_ID, build()) }
    }

    /** Shows it again when Android still has what was there before. When it is not there at all, the person has wiped it away. */
    @Synchronized
    private fun showWhenBehind(): Boolean {
        val there = runCatching { manager.activeNotifications }.getOrNull()?.firstOrNull { it.id == ServiceHostImpl.NOTIFICATION_ID && it.tag == null }
        if (isHidden || there == null || there.notification.extras.getLong(STAMP) == stamp) return false
        show()
        return true
    }

    companion object {
        private const val TRIES = 4
        private const val STAMP = "online.fambrella.stamp"

        /** What a new process shows before it knows anything itself: what the one before it has shown. */
        fun first(memory: Memory): Look = Look.read(memory.look) ?: Look(Mood.Connecting)

        /** Who may read it on the lock screen. It names nobody, see also [LockScreen]. */
        fun visibility(look: Look, keepsAway: Boolean): Int =
            if (keepsAway || look.healthCard || look.mood == Mood.Leaving || look.mood == Mood.Stopped) NotificationCompat.VISIBILITY_SECRET
            else NotificationCompat.VISIBILITY_PUBLIC
    }

    private fun page(now: Look): String = when {
        now.mood == Mood.Leaving -> "/home"
        now.off -> "/licence"
        else -> now.link?.takeIf { now.mood == Mood.Connected } ?: "/protection"
    }

    /** Forgets what it showed, for sign-out. */
    @Synchronized
    fun forget() {
        check?.cancel()
        look = Look(Mood.Connecting)
        shown = null
        memory.look = null
    }

    /** The notification as it is now. */
    @Synchronized
    fun build(): Notification {
        val now = current
        if (now != shown && now == look) memory.look = now.write()
        shown = now
        val t = texts()
        channels.ensureService(t)
        val title = if (now.off && now.mood != Mood.Leaving) R.string.fb_core_service_off else when (now.mood) {
            Mood.Connected -> R.string.fb_core_service_connected
            Mood.Connecting -> R.string.fb_core_service_connecting
            Mood.Offline -> R.string.fb_core_service_offline
            Mood.Leaving -> R.string.fb_core_service_leaving
            Mood.Stopped -> R.string.fb_core_service_paused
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
            .addExtras(Bundle().apply { putLong(STAMP, stamp) })
            .setShowWhen(false)
            .setVisibility(visibility(now, lockScreen.keepsAway))
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_DEFERRED)
            .build()
    }
}
