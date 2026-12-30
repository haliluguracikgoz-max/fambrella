package online.fambrella.alert.quick

import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.UserManager
import online.fambrella.alert.R
import online.fambrella.alert.Standing
import online.fambrella.alert.own.SosActivity
import online.fambrella.core.FbCoreApi

/** What the icon of the app offers when it is held: SOS, silent SOS and "I'm OK", in the language of the app. */
internal class Shortcuts(private val app: Context, private val core: FbCoreApi) {
    /** Where an SOS would reach nobody, only that one is left; it then leads to the emergency number. */
    fun refresh(standing: Standing, canSayOk: Boolean) {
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
        val silent = shortcut(SILENT, R.string.fb_alert_tile_silent, R.drawable.fb_alert_short_silent, 1, QuickActivity.intent(app, QuickActivity.SILENT_SOS))
        val ok = shortcut(OK, R.string.fb_alert_ok, R.drawable.fb_alert_short_ok, 2, QuickActivity.intent(app, QuickActivity.OK))
        val offered = listOfNotNull(sos, silent.takeIf { standing == Standing.On }, ok.takeIf { canSayOk })
        manager.removeDynamicShortcuts(listOf(SILENT, OK) - offered.map { it.id }.toSet())
        // Adds to those of others, for example of conversations.
        manager.addDynamicShortcuts(offered)
    }

    private companion object {
        const val SOS = "sos"
        const val SILENT = "silent-sos"
        const val OK = "ok"
    }
}
