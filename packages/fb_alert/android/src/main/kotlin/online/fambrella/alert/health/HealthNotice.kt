package online.fambrella.alert.health

import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import online.fambrella.alert.R
import online.fambrella.core.DeviceConfig
import online.fambrella.core.FbChannel
import online.fambrella.core.FbCoreApi
import online.fambrella.core.Ring

/**
 * The quiet notification on the lock screen that opens the card.
 *
 * Android 16 writes out one thing there, the most important of those that are new. What has been seen is an icon in a
 * pill below, and whoever wants to help does not look for a card in it. So it is laid there anew when the screen goes
 * dark, but only once after the phone was unlocked: what has come to the locked phone since then stays where it is.
 * A page of ours above the lock screen counts as unlocking, see [uncovered].
 */
internal class HealthNotice(
    private val app: Context,
    private val core: FbCoreApi,
    private val health: Health,
    /** An own silent SOS runs: nothing on the phone may change. */
    private val hushed: () -> Boolean,
) {
    private val notes = app.getSystemService(NotificationManager::class.java)
    private val keyguard = app.getSystemService(KeyguardManager::class.java)
    private var listens = false

    @Volatile private var isOn = false

    @Volatile private var unlocked = false

    /**
     * Whether the lock screen was there when the screen came on. On a phone without one Android says "unlocked" every
     * time the screen lights up, also for an alert of ours.
     */
    @Volatile private var wasLocked = false

    private val screen = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.action) {
                Intent.ACTION_SCREEN_ON -> wasLocked = keyguard.isKeyguardLocked
                Intent.ACTION_USER_PRESENT -> if (wasLocked) unlocked = true
                else -> runCatching(::onDark)
            }
        }
    }

    /** Puts it up or takes it away. Whoever wipes it off gets it back; for good it goes only with the switch in the app. */
    fun follow(config: DeviceConfig?) {
        isOn = health.page(config) != null
        listen(isOn)
        val there = notes.activeNotifications.firstOrNull { it.tag == TAG }?.notification?.extras?.getCharSequence(Notification.EXTRA_TITLE)
        if (!isOn) {
            if (there != null) core.notifier.cancel(TAG)
        } else {
            val texts = health.texts(app)
            if (there?.toString() != health.title(texts)) put(texts)
        }
    }

    private fun listen(on: Boolean) {
        if (on == listens) return
        listens = on
        if (!on) return app.unregisterReceiver(screen)
        wasLocked = keyguard.isKeyguardLocked
        val changes = IntentFilter(Intent.ACTION_SCREEN_OFF).apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_USER_PRESENT)
        }
        // Only Android itself can send these three. The unlocking comes from its lock screen, which is an app of its own: a
        // receiver that is closed to other apps never hears of it.
        ContextCompat.registerReceiver(app, screen, changes, ContextCompat.RECEIVER_EXPORTED)
    }

    /**
     * A page of ours has lain above the lock screen, the card itself or the siren of somebody who is looking for this
     * person. Android then takes everything on the lock screen for seen, and whoever needs the card next, or once more,
     * would find an icon. So it is laid there anew at once, and again when the screen goes dark.
     */
    fun uncovered() {
        if (!keyguard.isKeyguardLocked) return
        unlocked = true
        onDark()
        unlocked = true
    }

    private fun onDark() {
        if (!isOn || !unlocked || hushed() || isAlertThere()) return
        unlocked = false
        put(health.texts(app))
    }

    /** An alert of ours that nobody has answered yet always comes before the card. */
    private fun isAlertThere(): Boolean {
        val urgent = setOf(
            core.notifier.channelId(FbChannel.Sos, Ring.Card), core.notifier.channelId(FbChannel.Sos, Ring.Alarm),
            core.notifier.channelId(FbChannel.Checkin), core.notifier.channelId(FbChannel.Safety),
        )
        return notes.activeNotifications.any { it.notification.channelId in urgent }
    }

    private fun put(texts: Context) {
        val builder = core.notifier.builder(FbChannel.Health)
            .setContentTitle(health.title(texts))
            .setContentText(texts.getString(R.string.fb_alert_health_hint))
            .setContentIntent(HealthActivity.pending(app))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setSortKey("z")
            .setOngoing(true)
            .setAutoCancel(false)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setLocalOnly(true)
        core.notifier.post(TAG, builder.build())
    }

    private companion object {
        const val TAG = "health"
    }
}
