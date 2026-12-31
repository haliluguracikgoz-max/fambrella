package online.fambrella.alert.board

import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import java.time.Duration
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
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
import online.fambrella.alert.own.OwnWay
import online.fambrella.alert.ring.Ringer
import online.fambrella.alert.ring.Tune
import online.fambrella.core.Delivery
import online.fambrella.core.FbChannel
import online.fambrella.core.FbCoreApi
import online.fambrella.core.FbPerson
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
    /** Whether the person is on the way to their own SOS, or in the middle of it. */
    private val way: () -> OwnWay.State,
    /** The person has the card in front of them. */
    private val isCardOpen: () -> Boolean,
) : AlertWorld {
    /** How a notification appears. */
    private enum class Manner {
        /** It lies there, without a sound and without a word. */
        Lies,

        /** It comes down from above. */
        Falls,

        /** Android opens the card with it, or lets it come down where somebody uses the phone. */
        Fills,
    }

    private val notes = app.getSystemService(NotificationManager::class.java)
    private val power = app.getSystemService(PowerManager::class.java)
    private val keyguard = app.getSystemService(KeyguardManager::class.java)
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
        ringer.ring(Tune.of(alert.kind), id, now.elapsedMs - (now - alert.since), alert.ringLeftMs(now), alert.kind.isAboutOthers)
    }

    override suspend fun isHeard(): Boolean = ringer.isHeard()

    override suspend fun awaitHeard() = ringer.awaitHeard()

    /**
     * Somebody who is looking at the app gets the card at once. Everybody else gets it from Android, which decides
     * whether it fills the screen or comes down from above. Nobody gets it above their own SOS.
     */
    override suspend fun show(alert: Alert, call: Boolean, current: () -> Boolean): Boolean {
        // Something quiet never lights up a dark screen. There it only lies, and can be read as always.
        if (call && alert.isQuiet && !(power.isInteractive && isCardStill())) return post(alert, call = false, current)
        if (call && core.appVisible.value && isFree()) {
            val shown = post(alert, call = false, current)
            awaitHand()
            if (!current()) return shown
            if (isFree() && AlertActivity.start(app) && opens()) return true
            // The screen that was visible has just closed, and Android has taken no notice of us. Then it is its turn.
        }
        val shown = post(alert, call, current)
        if (!isFree()) return shown
        // Without the permission to fill the screen a dark one would stay dark.
        val mayFill = Build.VERSION.SDK_INT < 34 || notes.canUseFullScreenIntent()
        if (call && current() && !mayFill) lightUp()
        if (call) {
            core.scope.launch {
                val isSeen = { !isFree() || canBeSeen(isCardOpen(), power.isInteractive, keyguard.isKeyguardLocked, mayFill) }
                untilSeen(isSeen, { current() && ringer.isHeard() }) { post(alert, call = true, current) }
            }
        }
        return shown
    }

    private suspend fun post(alert: Alert, call: Boolean, current: () -> Boolean): Boolean {
        val builder = notification(alert)
        return synchronized(removed) {
            if (!current()) return true
            if (alert.isNeutral) return lay(alert, builder)
            val manner = manner(alert, call)
            when (manner) {
                Manner.Lies -> builder.setOnlyAlertOnce(true).setSilent(true)
                Manner.Falls -> builder.setSilent(false)
                Manner.Fills -> builder.setSilent(false).setFullScreenIntent(AlertActivity.pending(app), true)
            }
            // Android fills the screen only for a notification that is new: not for the next round of a siren, nor after
            // this process was killed and has left its notification behind.
            if (manner == Manner.Fills && notes.activeNotifications.any { it.tag == alert.tag }) hide(alert)
            core.notifier.post(alert.tag, builder.build())
        }
    }

    /**
     * Without a sound and without light, but every round lies on top anew. It comes down from above only before somebody
     * who is using the phone, or when it is one of those that sound like a message. And never when a silent SOS of this
     * phone has held it back: nothing may show that that is over.
     */
    private fun lay(alert: Alert, builder: NotificationCompat.Builder): Boolean {
        val round = alert.message?.id
        val before = notes.activeNotifications.firstOrNull { it.tag == alert.tag }
        val isNew = before?.notification?.extras?.getString(ROUND) != round
        if (isNew && before != null) hide(alert)
        val inUse = power.isInteractive && !keyguard.isKeyguardLocked
        val may = isNew && !alert.heldBack && !isCardOpen() && (alert.soundsLikeMessage || inUse && isCardStill())
        builder.setSilent(!may).setOnlyAlertOnce(!isNew)
            .addExtras(Bundle().apply { putString(ROUND, round) })
        return core.notifier.post(alert.tag, builder.build())
    }

    /** Whether the channel of the cards makes no sound. The person may have given it one of their own. */
    private fun isCardStill(): Boolean {
        val channel = notes.getNotificationChannel(core.notifier.channelId(FbChannel.Sos, Ring.Card))
        return channel?.sound == null && channel?.shouldVibrate() != true
    }

    private fun manner(alert: Alert, call: Boolean): Manner {
        val way = way()
        return when {
            !call -> Manner.Lies
            way == OwnWay.State.Free -> Manner.Fills
            // What asks for the person themselves needs an answer, also on that page.
            way == OwnWay.State.InFront && alert.kind.isAboutOthers -> Manner.Lies
            else -> Manner.Falls
        }
    }

    private fun isFree() = way() == OwnWay.State.Free

    /** A button that is being held must not be pulled away from under the finger: it may be the one for the own SOS. */
    private suspend fun awaitHand() {
        withTimeoutOrNull((core.config.value?.sos?.holdMs?.toLong() ?: 0L).coerceIn(2000, 5000) + HAND_MS) { FbPerson.isTouching.first { !it } }
    }

    private suspend fun opens(): Boolean = withTimeoutOrNull(OPENS_MS) { while (!isCardOpen()) delay(50) } != null

    private suspend fun notification(alert: Alert): NotificationCompat.Builder {
        val message = alert.message
        val builder = if (message == null) core.notifier.builder(FbChannel.Sos, Ring.Card) else core.notifier.builder(message, Ring.Card)
        // The words of the core are all that anybody may read there, also after an answer.
        if (alert.isNeutral) {
            return builder.setContentIntent(AlertActivity.neutral(app, alert.key)).setDeleteIntent(AlertReceiver.wiped(app, alert.key))
                .setAutoCancel(false).onWatch(discreet = true)
        }
        val card = Cards(core.localized(app)).of(alert, around())
        // The server's own words, until this phone knows better: about its own countdown, an answer, a siren nobody heard.
        val missed = alert.isMissed(clock.now())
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
        const val ROUND = "online.fambrella.alert.round"
        const val LIGHT_MS = 3000L
        const val OPENS_MS = 2000L

        /** So much longer than the button has to be held. */
        const val HAND_MS = 1000L

        /** So long the card can say that an answer has arrived after all. */
        val ANSWER: Duration = Duration.ofMinutes(10)
    }
}
