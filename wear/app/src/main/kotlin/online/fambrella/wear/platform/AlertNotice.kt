package online.fambrella.wear.platform

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import online.fambrella.watchlink.ActionKind
import online.fambrella.wear.R
import online.fambrella.wear.app
import online.fambrella.wear.core.Alert
import online.fambrella.wear.core.AlertKind
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.core.mayCover
import online.fambrella.wear.text.body
import online.fambrella.wear.text.inLanguage
import online.fambrella.wear.text.text
import online.fambrella.wear.text.title
import online.fambrella.wear.ui.AlertActivity

/**
 * Brings alerts before the wearer's eyes. While the app is open the alert takes the whole screen at once. Otherwise it is
 * a notification of the highest importance: Wear OS knows no full-screen intents, so the system decides what lights up.
 */
class AlertNotice(private val context: Context) {
    private val manager = NotificationManagerCompat.from(context)

    /** The wearer has not switched them off. If they have, the phone's own may come through instead. */
    val allowed: Boolean
        get() = manager.areNotificationsEnabled() &&
            manager.getNotificationChannel(LOUD)?.importance != NotificationManager.IMPORTANCE_NONE

    /** [onPage]: the key of the alert that is on the glass right now. [canOpen]: another one may take its place at once. */
    fun update(before: WatchState, after: WatchState, onPage: String?, canOpen: Boolean) {
        for (alert in before.alerts) if (after.alerts.none { it.key == alert.key }) manager.cancel(alert.key, ID)
        val shown = after.alerts.find { it.key == onPage }
        for (alert in after.alerts) {
            val old = before.alerts.find { it.key == alert.key }
            val new = old?.envelopeId != alert.envelopeId
            val changed = old?.run { kind != alert.kind || coming != alert.coming || problem != alert.problem || due != alert.due } ?: true
            when {
                alert.key == onPage -> Unit // the page itself shows every change
                new && canOpen && alert.mayCover(shown) -> {
                    // The notification stays behind it, should the page not come up.
                    show(alert, after.summary?.lang, again = true)
                    context.startActivity(AlertActivity.intent(context, alert.key).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }
                // That an answer did not get through must be seen as well.
                new || changed -> show(alert, after.summary?.lang, again = !new && alert.problem == null)
            }
        }
    }

    /** All that are open, without another shake of the wrist: the wearer has turned away from them, or the watch was restarted. */
    fun showAll(state: WatchState) = state.alerts.forEach { show(it, state.summary?.lang, again = true) }

    /** It is on the glass, so its notification is not needed. */
    fun hide(alert: Alert) = manager.cancel(alert.key, ID)

    private fun show(alert: Alert, lang: String?, again: Boolean) {
        val words = context.inLanguage(lang)
        val open = PendingIntent.getActivity(
            context, 0, AlertActivity.intent(context, alert.key), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val text = alert.problem?.let { words.resources.text(it) } ?: words.resources.body(alert)
        val notice = NotificationCompat.Builder(context, channel(words, alert))
            .setSmallIcon(R.drawable.ic_stat_fambrella)
            .setContentTitle(words.resources.title(alert))
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setCategory(if (alert.quiet) NotificationCompat.CATEGORY_STATUS else NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setWhen(alert.at)
            .setTimeoutAfter((alert.until - System.currentTimeMillis()).coerceAtLeast(1))
            .setContentIntent(open)
            .setDeleteIntent(AlertAnswer.away(context, alert.key))
            .setLocalOnly(true)
            .setSilent(again)
        fun action(text: Int, help: Boolean = false) {
            notice.addAction(0, words.getString(text), AlertAnswer.answer(context, alert.key, help))
        }
        when (alert.kind) {
            AlertKind.SIREN -> action(R.string.im_here)
            AlertKind.SOS -> if (!alert.coming && alert.yesToken != null) action(R.string.im_coming)
            AlertKind.TIMER -> action(R.string.ok)
            AlertKind.CHECKIN, AlertKind.CHECKIN_LOUD -> {
                action(R.string.ok)
                action(R.string.help, help = true)
            }
            AlertKind.HELP, AlertKind.SOS_CLOSED, AlertKind.SOS_OVER -> Unit
        }
        // The server's own buttons, as far as they need no other page.
        for (own in alert.actions) if (own.kind == ActionKind.SERVER) {
            notice.addAction(0, own.label, AlertAnswer.own(context, alert.key, own.id))
        }
        try {
            manager.notify(alert.key, ID, notice.build())
        } catch (_: SecurityException) {
            // Notifications are not allowed. The wrist shakes all the same, and the home screen asks for the permission.
        }
    }

    /**
     * [Buzzer] shakes the wrist in the rhythm of the alert. The channel does it too, should the app be held back, but not
     * like an alarm for good news. A quiet alert only lies in the list: danger may stand next to the wearer, and with more
     * importance than this the system itself may light up the glass for it.
     */
    private fun channel(words: Context, alert: Alert): String {
        val (id, name) = when {
            alert.quiet -> QUIET to R.string.channel_quiet
            alert.kind == AlertKind.SOS_OVER -> OVER to R.string.done_sos_over
            else -> LOUD to R.string.channel_alerts
        }
        val importance = if (alert.quiet) NotificationManager.IMPORTANCE_LOW else NotificationManager.IMPORTANCE_HIGH
        manager.createNotificationChannel(
            NotificationChannel(id, words.getString(name), importance).apply {
                enableVibration(id == LOUD)
                if (id == LOUD) vibrationPattern = longArrayOf(0, 400, 150, 400)
                // Not as an alarm: that would cut short the one of the [Buzzer].
                setSound(null, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build())
            },
        )
        return id
    }

    private companion object {
        const val LOUD = "alerts"
        const val QUIET = "quiet"
        const val OVER = "over"
        const val ID = 1
    }
}

/** What the wearer does with the notification itself: an answer, or swiping it away. */
class AlertAnswer : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val key = intent.data?.schemeSpecificPart ?: return
        val app = context.app
        val action = intent.action.orEmpty()
        val event = when {
            action == AWAY -> Event.AlertPutAway(key)
            action.startsWith(OWN) -> Event.AnswerAlert(key, action = action.removePrefix(OWN))
            else -> Event.AnswerAlert(key, help = action == HELP)
        }
        app.finishing(this) { app.core.on(event) }
    }

    companion object {
        private const val YES = "yes"
        private const val HELP = "help"
        private const val AWAY = "away"
        private const val OWN = "own "

        fun answer(context: Context, key: String, help: Boolean): PendingIntent = intent(context, key, if (help) HELP else YES)

        /** [id]: which of the server's own buttons. */
        fun own(context: Context, key: String, id: String): PendingIntent = intent(context, key, OWN + id)

        fun away(context: Context, key: String): PendingIntent = intent(context, key, AWAY)

        private fun intent(context: Context, key: String, action: String): PendingIntent = PendingIntent.getBroadcast(
            context, 0,
            Intent(context, AlertAnswer::class.java).setAction(action).setData(Uri.fromParts("alert", key, null)),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}
