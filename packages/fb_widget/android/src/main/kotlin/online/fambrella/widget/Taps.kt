package online.fambrella.widget

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import online.fambrella.core.FbCoreApi

/** What a tap does. Null where a picture is only looked at. */
internal interface Taps {
    /** Opens a screen of the app, or its first one. */
    fun open(link: String?): PendingIntent?

    fun ok(): PendingIntent?

    fun answer(question: Question, help: Boolean): PendingIntent?

    /** The hold screen, also over the lock screen. */
    fun sos(): PendingIntent?
}

/** The taps of the real widgets. All of them stay within this app, and nobody can change them on their way. */
internal class WidgetTaps(private val context: Context, private val core: FbCoreApi) : Taps {
    override fun open(link: String?): PendingIntent = core.openIntent(link ?: "/home")

    override fun ok(): PendingIntent = press("ok") { }

    override fun answer(question: Question, help: Boolean): PendingIntent = press("${question.checkinId}/${if (help) "help" else "ok"}") {
        putExtra(FbPressReceiver.CHECKIN, question.checkinId)
        putExtra(FbPressReceiver.TOKEN, if (help) question.helpToken else question.okToken)
        putExtra(FbPressReceiver.HELP, help)
    }

    /**
     * `fb_alert` shows it, whether somebody is signed in or not. A tap alone never starts an SOS: a pocket can tap.
     */
    override fun sos(): PendingIntent = PendingIntent.getActivity(
        context, 0, Intent(SOS).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), FLAGS,
    )

    /** [name] tells the presses apart, because Android does not look at the extras. */
    private fun press(name: String, extras: Intent.() -> Unit): PendingIntent = PendingIntent.getBroadcast(
        context, 0,
        Intent(context, FbPressReceiver::class.java).setData(Uri.fromParts("fb-widget", name, null))
            // A finger waits for it, so it does not stand in line behind the news of the system.
            .addFlags(Intent.FLAG_RECEIVER_FOREGROUND)
            .apply(extras),
        FLAGS,
    )

    private companion object {
        const val SOS = "online.fambrella.action.SOS"
        const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    }
}
