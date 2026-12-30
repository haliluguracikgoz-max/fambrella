package online.fambrella.alert.board

import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import java.time.Duration
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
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
    /** The person has the card in front of them. */
    private val isCardOpen: () -> Boolean,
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

    override suspend fun awaitHeard() = ringer.awaitHeard()

    /**
     * Somebody who is looking at the app gets the card at once. Everybody else gets it from Android, which decides
     * whether it fills the screen or comes down from above.
     */
    override suspend fun show(alert: Alert, call: Boolean, current: () -> Boolean): Boolean {
        if (call && core.appVisible.value) {
            val shown = post(alert, fills = false, current)
            if (!current()) return shown
            if (AlertActivity.start(app) && opens()) return true
            // The screen that was visible has just closed, and Android has taken no notice of us. Then it is its turn.
        }
        val shown = post(alert, fills = call, current)
        // Without the permission to fill the screen a dark one would stay dark.
        if (call && current() && Build.VERSION.SDK_INT >= 34 && !notes.canUseFullScreenIntent()) lightUp()
        if (call) core.scope.launch { insist(alert, current) }
        return shown
    }

    /**
     * It rings and the screen stays dark: the part of Android that shows notifications is just starting anew, and has
     * forgotten ours. Then it gets it once more.
     */
    private suspend fun insist(alert: Alert, current: () -> Boolean) {
        repeat(DARK_TIMES) {
            val lit = withTimeoutOrNull(DARK_MS) { while (!power.isInteractive && !isCardOpen()) delay(200) } != null
            if (lit || !current() || !ringer.isHeard()) return
            post(alert, fills = true, current)
        }
    }

    private suspend fun post(alert: Alert, fills: Boolean, current: () -> Boolean): Boolean {
        val builder = notification(alert)
        if (fills) builder.setFullScreenIntent(AlertActivity.pending(app), true) else builder.setOnlyAlertOnce(true).setSilent(true)
        return synchronized(removed) {
            if (!current()) return true
            // Android fills the screen only for a notification that is new: not for the next round of a siren, nor after
            // this process was killed and has left its notification behind.
            if (fills && notes.activeNotifications.any { it.tag == alert.tag }) hide(alert)
            core.notifier.post(alert.tag, builder.build())
        }
    }

    private suspend fun opens(): Boolean = withTimeoutOrNull(OPENS_MS) { while (!isCardOpen()) delay(50) } != null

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
            .onWatch(alert.isDiscreet)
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
        const val OPENS_MS = 2000L
        const val DARK_MS = 5000L
        const val DARK_TIMES = 5

        /** So long the card can say that an answer has arrived after all. */
        val ANSWER: Duration = Duration.ofMinutes(10)
    }
}
