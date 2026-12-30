package online.fambrella.alert.own

import android.content.Context
import androidx.core.app.NotificationCompat
import online.fambrella.alert.R
import online.fambrella.alert.sos.SosRecord
import online.fambrella.core.FbChannel
import online.fambrella.core.FbCoreApi
import online.fambrella.core.Ring

/** The notification of a loud SOS from this phone: who knows by now, and the way back to its page. A silent one has none. */
internal class OwnNotice(private val app: Context, private val core: FbCoreApi) {
    private var shown: Triple<String, SosPage, Boolean>? = null

    /** [call]: come to the front, because the person sees no screen of ours. Null: there is nothing to show. */
    fun show(record: SosRecord?, page: SosPage?, call: Boolean) {
        if (record == null || page == null) {
            if (shown != null) core.notifier.cancel(TAG)
            shown = null
            return
        }
        // How somebody's state looks is only seen on the page.
        val now = Triple(record.id, page.copy(people = emptyList(), disc = SosPage.Disc.Done), call)
        if (now == shown && !call) return
        shown = now
        val texts = core.localized(app)
        val builder = core.notifier.builder(FbChannel.Sos, Ring.Card)
            .setContentTitle(page.title)
            .setContentText(page.line ?: texts.getString(R.string.fb_alert_sos_on))
            .setContentIntent(SosActivity.pending(app))
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(!call)
            .setWhen(record.askedAt.toEpochMilli())
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .extend(NotificationCompat.WearableExtender().setBridgeTag("fambrella_alert"))
        page.buttons.forEach { button ->
            when (val does = button.does) {
                is SosPage.Does.Text -> builder.addAction(0, button.label, SosActivity.pending(app, text = does.key))
                SosPage.Does.Emergency -> builder.addAction(0, button.label, SosActivity.pending(app, emergency = true))
                else -> Unit
            }
        }
        if (call) builder.setFullScreenIntent(SosActivity.pending(app), true) else builder.setSilent(true)
        core.notifier.post(TAG, builder.build())
    }

    /** All notifications of the app are gone; the next [show] brings this one back. */
    fun forget() {
        shown = null
    }

    private companion object {
        const val TAG = "own-sos"
    }
}
