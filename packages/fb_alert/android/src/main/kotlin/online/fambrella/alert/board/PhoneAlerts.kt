package online.fambrella.alert.board

import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import java.time.Duration
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import online.fambrella.alert.AlertReceiver
import online.fambrella.alert.PhoneClock
import online.fambrella.alert.board.Alert.Kind
import online.fambrella.alert.board.Alert.Phase
import online.fambrella.alert.board.Alert.Reply
import online.fambrella.alert.card.AlertActivity
import online.fambrella.alert.card.Around
import online.fambrella.alert.card.Card
import online.fambrella.alert.card.Cards
import online.fambrella.alert.card.Press
import online.fambrella.alert.ring.Ringer
import online.fambrella.alert.ring.Tune
import online.fambrella.core.Delivery
import online.fambrella.core.FbChannel
import online.fambrella.core.FbCoreApi
import online.fambrella.core.ReceiptState
import online.fambrella.core.Ring
import online.fambrella.core.parseJsonObject

/** The phone as alerts see it: speaker, notification, screen, disk and server. */
internal class PhoneAlerts(
    private val app: Context,
    private val core: FbCoreApi,
    private val clock: PhoneClock,
    private val ringer: Ringer,
    private val around: () -> Around,
    private val quiet: () -> Boolean,
    private val onCrash: () -> Unit,
) : AlertWorld {
    private val notes = app.getSystemService(NotificationManager::class.java)
    private val power = app.getSystemService(PowerManager::class.java)
    private val removed = mutableMapOf<String, Int>()
    private var sounding: String? = null

    override fun now() = clock.now()

    override suspend fun load(): JsonObject? {
        core.awaitReady()
        return core.storage.read(FILE)?.let { parseJsonObject(it.decodeToString()) }
    }

    override suspend fun save(board: JsonObject) = core.storage.write(FILE, board.toString().encodeToByteArray())

    override val hushed: Boolean get() = quiet()

    override fun ring(alert: Alert?) {
        val id = alert?.let { "${it.key}@${it.since.wallMs}" }
        if (id == sounding) return
        sounding = id
        if (alert == null || id == null) return ringer.stop()
        // Without the service in the foreground Android lets us play, but nobody hears it.
        core.service.wake("alert")
        val now = clock.now()
        ringer.ring(Tune.of(alert.kind), id, now.elapsedMs - (now - alert.since), alert.ringLeftMs(now))
    }

    override suspend fun isHeard(): Boolean = ringer.isHeard()

    override suspend fun show(alert: Alert, call: Boolean, current: () -> Boolean): Boolean {
        val builder = notification(alert)
        // Somebody who is looking at the app gets the card at once; everybody else gets it from Android, which decides
        // whether it fills the screen or comes down from above.
        val direct = call && core.appVisible.value
        if (call && !direct) builder.setFullScreenIntent(AlertActivity.pending(app), true)
        else builder.setOnlyAlertOnce(true).setSilent(true)
        val shown = synchronized(removed) {
            if (!current()) return@synchronized true
            // Android fills the screen only for a notification that is new: not for the next round of a siren, nor after
            // this process was killed and has left its notification behind.
            if (call && !direct && notes.activeNotifications.any { it.tag == alert.tag }) hide(alert)
            core.notifier.post(alert.tag, builder.build())
        }
        if (!call || !current()) return shown
        if (direct) return AlertActivity.start(app) || shown
        // Without the permission to fill the screen a dark one would stay dark.
        if (Build.VERSION.SDK_INT >= 34 && !notes.canUseFullScreenIntent()) lightUp()
        return shown
    }

    private suspend fun notification(alert: Alert): NotificationCompat.Builder {
        val card = Cards(core.localized(app)).of(alert, around())
        val message = alert.message
        val builder = if (message == null) core.notifier.builder(FbChannel.Sos, Ring.Card) else core.notifier.builder(message, Ring.Card)
        // The server's own words, until this phone knows better: about its own countdown, an answer, a siren nobody heard.
        val missed = alert.kind == Kind.Siren && alert.phase == Phase.Quiet
        if (message == null || alert.answer != null || missed) {
            builder.setContentTitle(card.title).setContentText(card.line).setStyle(NotificationCompat.BigTextStyle().bigText(card.line))
        }
        builder.clearActions()
        card.buttons.filter { it.press != Press.Close }.take(3).forEachIndexed { i, button -> builder.addAction(0, button.label, does(alert, i, button)) }
        val link = message?.notify?.link?.takeIf { alert.answer != null }
        builder.setContentIntent(if (link != null) core.openIntent(link) else AlertActivity.pending(app, alert.key))
            .setDeleteIntent(AlertReceiver.wiped(app, alert.key))
            .setAutoCancel(false)
            .setOngoing(alert.phase == Phase.Ringing)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            // The watch gets it from us, not from Android a second time.
            .extend(NotificationCompat.WearableExtender().setBridgeTag("fambrella_alert"))
        if (alert.phase == Phase.Ringing && (alert.kind == Kind.Due || alert.kind == Kind.Crash)) {
            builder.setWhen(System.currentTimeMillis() + alert.ringLeftMs(clock.now())).setShowWhen(true)
                .setUsesChronometer(true).setChronometerCountDown(true)
        }
        return builder
    }

    private fun does(alert: Alert, i: Int, button: Card.Button) = when (val press = button.press) {
        is Press.Open -> core.openIntent(press.link)
        is Press.Answer, Press.AllWell, Press.GetHelp -> AlertReceiver.pressed(app, alert.key, i, press)
        else -> AlertActivity.pending(app, alert.key, i, press)
    }

    private fun lightUp() {
        if (power.isInteractive) return
        @Suppress("DEPRECATION")
        val light = PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP
        runCatching { power.newWakeLock(light, "fambrella:light").acquire(LIGHT_MS) }
    }

    override fun hide(alert: Alert) = synchronized(removed) {
        removed.merge(alert.tag, 1, Int::plus)
        core.notifier.cancel(alert.tag)
    }

    /** Whether the end of this notification was our own doing. Asked once for every end the core reports. */
    fun wasRemoved(tag: String): Boolean = synchronized(removed) {
        val times = removed.remove(tag) ?: return false
        if (times > 1) removed[tag] = times - 1
        true
    }

    override fun receipt(envelopeId: String, state: ReceiptState) = core.receipt(envelopeId, state)

    override suspend fun send(alert: Alert, id: String, token: String): Reply {
        // The phone's own alarm would remind once more.
        if (alert.kind == Kind.Due) core.reminders.done(alert.tag)
        return when (val end = core.act(token, wait = ANSWER, id = id)) {
            is Delivery.Delivered -> Reply.Delivered
            is Delivery.Refused -> Reply.Refused(end.message)
            Delivery.Expired -> Reply.Refused(null)
            Delivery.Waiting -> Reply.Waiting
        }
    }

    override fun notice(token: String) {
        core.scope.launch { core.act(token) }
    }

    override fun crashed() = onCrash()

    private companion object {
        const val FILE = "fb_alert_board"
        const val LIGHT_MS = 3000L

        /** So long the card can say that an answer has arrived after all. */
        val ANSWER: Duration = Duration.ofMinutes(10)
    }
}
