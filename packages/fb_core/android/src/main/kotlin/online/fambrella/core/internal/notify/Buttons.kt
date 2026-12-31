package online.fambrella.core.internal.notify

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.RemoteInput
import java.security.MessageDigest
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.Action
import online.fambrella.core.Delivery
import online.fambrella.core.Envelope
import online.fambrella.core.FbCore
import online.fambrella.core.R
import online.fambrella.core.internal.remind.ReminderPlan
import online.fambrella.core.text

/** One press on a button of a notification. */
internal class Press private constructor(
    /** The id of the button. */
    val button: String,
    val tag: String,
    /** What the server wants back, or null for "later". */
    val token: String?,
    /** What the person wrote. */
    val input: String?,
    val minutes: Int,
    /** What the notification was made from. */
    val envelope: Envelope,
) {
    companion object {
        /** The name of the text a person writes into a notification. */
        const val INPUT = "text"
        private const val ACTION = "online.fambrella.core.PRESS"

        /** The intent behind a button. */
        fun intent(context: Context, button: Action, envelope: Envelope): PendingIntent {
            val token = (button as? Action.Server)?.token
            val intent = Intent(context, FbButtonReceiver::class.java).setAction(ACTION)
                // Makes every button different for Android, which does not look at the extras.
                .setData(Uri.fromParts("fb", "${keyOf(token ?: envelope.id)}/${button.id}", null))
                .putExtra("button", button.id)
                .putExtra("tag", envelope.tag)
                .putExtra("token", token)
                .putExtra("minutes", (button as? Action.Snooze)?.minutes ?: 0)
                .putExtra("envelope", envelope.raw.toString())
            // Android writes the answer of the person into the intent, so that one has to be changeable.
            val change = when {
                (button as? Action.Server)?.input != true -> PendingIntent.FLAG_IMMUTABLE
                Build.VERSION.SDK_INT >= 31 -> PendingIntent.FLAG_MUTABLE
                else -> 0
            }
            return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or change)
        }

        /** Reads a press, or null when something is missing. */
        fun read(intent: Intent): Press? {
            if (intent.action != ACTION) return null
            return Press(
                button = intent.getStringExtra("button").orEmpty(),
                tag = intent.getStringExtra("tag") ?: return null,
                token = intent.getStringExtra("token"),
                input = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(INPUT)?.toString()?.trim()?.take(2000),
                minutes = intent.getIntExtra("minutes", 0),
                envelope = Envelope.parse(intent.getStringExtra("envelope") ?: return null) ?: return null,
            )
        }

        /** The queue key of a token: long enough to be unique, and no secret. */
        fun keyOf(token: String): String =
            MessageDigest.getInstance("SHA-256").digest(token.toByteArray()).take(12).joinToString("") { "%02x".format(it) }
    }
}

/** Receives the presses, and the wish to have the protection back. */
class FbButtonReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == START_AGAIN) return FbCore.impl(context).onStartAgain(goAsync())
        val press = Press.read(intent) ?: return
        FbCore.impl(context).onPress(press, goAsync())
    }

    internal companion object {
        private const val START_AGAIN = "online.fambrella.core.START_AGAIN"

        /** For the question that follows when the person has ended the app in Android's list. */
        fun startAgain(context: Context): PendingIntent = PendingIntent.getBroadcast(
            context, 0,
            Intent(context, FbButtonReceiver::class.java).setAction(START_AGAIN),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}

/** Buttons in notifications, with an honest answer in the notification itself. */
internal class Buttons(private val notifier: NotifierImpl, private val host: Host) {
    /** What the buttons need from the core. */
    interface Host {
        fun texts(): Context

        /**
         * Sends the token and waits a moment. The end is reported to [Buttons.onEnd], whenever it comes. Null when
         * an SOS was started instead, because the call for help did not get through.
         */
        suspend fun act(token: String, input: String?, button: String, tag: String): Delivery?

        /** Tells the server that the person has answered. */
        fun onAnswered(envelope: Envelope)

        /** Shows it again later. */
        suspend fun later(envelope: Envelope, minutes: Int)

        /** Whatever reminds of this has been answered. The notification still shows what becomes of the answer. */
        suspend fun stopReminding(tag: String)
    }

    /** Carries out a press. */
    suspend fun onPress(press: Press) {
        if (press.token == null) {
            notifier.remove(press.tag)
            return host.later(press.envelope, press.minutes)
        }
        notifier.ended(press.tag)
        // Right away, because Android shows a turning wheel after a written answer until something changes.
        notifier.restate(press.tag, null, host.texts().getString(R.string.fb_core_action_sending), null)
        // The server and this phone may both remind of the same thing, under the same tag.
        host.stopReminding(press.tag)
        if (ReminderPlan.idOf(press.envelope) == null) host.onAnswered(press.envelope)
        when (host.act(press.token, press.input, press.button, press.tag)) {
            null -> notifier.remove(press.tag)
            Delivery.Waiting -> {
                val texts = host.texts()
                notifier.restate(
                    press.tag, texts.getString(R.string.fb_core_action_waiting), texts.getString(R.string.fb_core_action_waiting_text), null,
                )
            }
            else -> Unit
        }
    }

    /** A press has come to its end, also one from before a restart. */
    suspend fun onEnd(tag: String, delivery: Delivery) {
        val texts = host.texts()
        val failed = texts.getString(R.string.fb_core_action_failed)
        val tryAgain = texts.getString(R.string.fb_core_action_failed_text)
        when (delivery) {
            is Delivery.Delivered -> {
                val message = message(delivery.json)
                // "Already taken" and "too early" stay until they are read. Whoever hears nothing takes the dose once more.
                val stays = message != null && delivery.json?.containsKey("counted") == true
                notifier.restate(tag, null, message ?: texts.getString(R.string.fb_core_action_sent), if (stays) null else SENT_MS)
            }
            is Delivery.Refused -> notifier.restate(tag, failed, delivery.message ?: tryAgain, null)
            Delivery.Expired -> notifier.restate(tag, failed, tryAgain, null)
            Delivery.Waiting -> Unit
        }
    }

    private fun message(body: JsonObject?): String? = body?.text("message")?.takeIf(String::isNotBlank)

    private companion object {
        /** Long enough to read "Ailene iletildi", short enough not to lie around. */
        const val SENT_MS = 4_000L
    }
}
