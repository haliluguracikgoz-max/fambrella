package online.fambrella.alert.quick

import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.UserManager
import online.fambrella.alert.R
import online.fambrella.alert.own.SosActivity
import online.fambrella.core.FbCoreApi

/** What the icon of the app offers when it is held: SOS, silent SOS and "I'm OK", in the language of the app. */
internal class Shortcuts(private val app: Context, private val core: FbCoreApi) {
    /** Without anybody signed in only the SOS is left, which then leads to the emergency number. */
    fun refresh() {
        // Android keeps them where nothing can be read before the first unlock.
        if (!app.getSystemService(UserManager::class.java).isUserUnlocked) return
        val manager = app.getSystemService(ShortcutManager::class.java) ?: return
        val texts = core.localized(app)
        fun shortcut(id: String, word: Int, icon: Int, rank: Int, intent: Intent) = ShortcutInfo.Builder(app, id)
            .setShortLabel(texts.getString(word))
            .setIcon(Icon.createWithResource(app, icon))
            .setRank(rank)
            .setIntent(intent)
            .build()

        val sos = shortcut(SOS, R.string.fb_alert_sos_word, R.drawable.fb_alert_short_sos, 0, SosActivity.intent(app))
        val more = listOf(
            shortcut(SILENT, R.string.fb_alert_tile_silent, R.drawable.fb_alert_short_silent, 1, QuickActivity.intent(app, QuickActivity.SILENT_SOS)),
            shortcut(OK, R.string.fb_alert_ok, R.drawable.fb_alert_short_ok, 2, QuickActivity.intent(app, QuickActivity.OK)),
        )
        if (core.session.value == null) manager.removeDynamicShortcuts(more.map { it.id })
        // Adds to those of others, for example of conversations.
        manager.addDynamicShortcuts(if (core.session.value == null) listOf(sos) else listOf(sos) + more)
    }

    private companion object {
        const val SOS = "sos"
        const val SILENT = "silent-sos"
        const val OK = "ok"
    }
}
