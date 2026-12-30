package online.fambrella.alert

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.alert.card.Press

/** Buttons of our notifications, what becomes of text messages, and the alarm of a running SOS. */
class AlertReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val part = AlertPart.get(context)
        val result = resultCode
        val pending = goAsync()
        // Before the work, so that the phone cannot fall asleep in between.
        part.core.service.wake("alert")
        val work = part.core.scope.launch { part.onBroadcast(intent, result) }
        part.core.scope.launch {
            withTimeoutOrNull(MOST_MS) { work.join() }
            pending.finish()
        }
    }

    internal companion object {
        const val PRESSED = "online.fambrella.alert.PRESSED"
        const val WIPED = "online.fambrella.alert.WIPED"
        const val WAKE = "online.fambrella.alert.WAKE"
        const val SMS_SENT = "online.fambrella.alert.SMS_SENT"
        const val SMS_DELIVERED = "online.fambrella.alert.SMS_DELIVERED"

        /** Android gives a receiver ten seconds. */
        private const val MOST_MS = 8000L

        fun intent(context: Context, action: String): Intent = Intent(context, AlertReceiver::class.java).setAction(action)

        /** A button that needs no screen. */
        fun pressed(context: Context, key: String, place: Int, press: Press): PendingIntent =
            pending(context, press.putInto(intent(context, PRESSED)).setData(Uri.fromParts("fb", key, "$place")))

        /** The notification of an alert was wiped away. */
        fun wiped(context: Context, key: String): PendingIntent =
            pending(context, intent(context, WIPED).setData(Uri.fromParts("fb", key, null)))

        /** The alert a button or a notification belongs to. */
        fun keyOf(intent: Intent): String? = intent.data?.schemeSpecificPart

        private fun pending(context: Context, intent: Intent) =
            // In the foreground: somebody has just pressed it and is waiting.
            PendingIntent.getBroadcast(context, 0, intent.addFlags(Intent.FLAG_RECEIVER_FOREGROUND), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
}
