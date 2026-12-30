package online.fambrella.wear.platform

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status
import online.fambrella.wear.R
import online.fambrella.wear.app
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.text.inLanguage
import online.fambrella.wear.text.title
import online.fambrella.wear.ui.MainActivity

/**
 * The wearer's own SOS outside the app: a line among the notifications and a small umbrella on the watch face that
 * leads back to it. While the phone has not taken the SOS over, the service also keeps the app alive to go on trying,
 * for the three minutes a short service gets; after that [Wakeup] and the return of the phone do it.
 * A silent SOS shows none of this and relies on those two alone.
 */
class SosService : Service() {
    override fun onDestroy() {
        if (running === this) running = null
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val state = app.core.state.value
        val text = text(this, state)
        try {
            // Whoever is started for the foreground must go there, even when the SOS is over by now.
            val notice = notice(this, text ?: inLanguage(state.summary?.lang).getString(R.string.done_sos_over))
            ServiceCompat.startForeground(this, ID, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE)
            // Not before: a service that has not come to the foreground yet must not be stopped.
            running = this
        } catch (_: IllegalStateException) {
            // The app has left the screen in the meantime, and the system no longer allows it.
            stopSelf()
            return START_NOT_STICKY
        }
        if (!state.undelivered) leave(keepNotice = text != null)
        return START_NOT_STICKY
    }

    override fun onTimeout(startId: Int) = leave(keepNotice = true)

    private fun leave(keepNotice: Boolean) {
        ServiceCompat.stopForeground(
            this, if (keepNotice) ServiceCompat.STOP_FOREGROUND_DETACH else ServiceCompat.STOP_FOREGROUND_REMOVE,
        )
        stopSelf()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val CHANNEL = "sos"
        private const val ID = 2
        private var running: SosService? = null

        /** Something the phone must have is still on this watch, and nobody has to keep quiet about it. */
        private val WatchState.undelivered: Boolean
            get() = openEmergency?.accepted == false || endings.isNotEmpty()

        fun update(context: Context, before: WatchState, after: WatchState) {
            val text = text(context, after)
            if (text == null) {
                running?.leave(keepNotice = false)
                if (text(context, before) != null) NotificationManagerCompat.from(context).cancel(ID)
                return
            }
            try {
                NotificationManagerCompat.from(context).notify(ID, notice(context, text))
            } catch (_: SecurityException) {
                // Notifications are not allowed. The app itself still shows everything.
            }
            if (!after.undelivered) {
                running?.leave(keepNotice = true)
            } else if (running == null) {
                try {
                    ContextCompat.startForegroundService(context, Intent(context, SosService::class.java))
                } catch (_: IllegalStateException) {
                    // Not allowed from the background. Wakeup goes on trying.
                }
            }
        }

        /** What to say about it, or null when there is nothing to show. */
        private fun text(context: Context, state: WatchState): String? {
            val emergency = state.openEmergency
            if (emergency == null && state.endings.isEmpty()) return null
            val words = context.inLanguage(state.summary?.lang).resources
            return if (emergency != null) words.title(emergency, state.phone) else words.getString(R.string.sos_ending)
        }

        private fun notice(context: Context, text: String): Notification {
            val words = context.inLanguage(context.app.core.state.value.summary?.lang)
            NotificationManagerCompat.from(context).createNotificationChannel(
                NotificationChannel(CHANNEL, words.getString(R.string.channel_sos), NotificationManager.IMPORTANCE_LOW),
            )
            // The watch face opens the same page without the SOS, with the number 0.
            val open = PendingIntent.getActivity(
                context, 1, MainActivity.sos(context), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val builder = NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_fambrella)
                .setContentTitle(text)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setContentIntent(open)
                .setOngoing(true)
                .setLocalOnly(true)
                .setOnlyAlertOnce(true)
            OngoingActivity.Builder(context, ID, builder)
                .setStaticIcon(R.drawable.ic_stat_fambrella)
                .setTouchIntent(open)
                .setStatus(Status.forPart(Status.TextPart(text)))
                .build()
                .apply(context)
            return builder.build()
        }
    }
}
