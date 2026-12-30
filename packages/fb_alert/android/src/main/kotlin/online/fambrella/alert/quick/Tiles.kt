package online.fambrella.alert.quick

import android.annotation.SuppressLint
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import online.fambrella.alert.AlertPart
import online.fambrella.alert.R
import online.fambrella.alert.Standing
import online.fambrella.alert.own.SosActivity
import online.fambrella.core.isSignedIn

/** A tile in the quick settings, which also work on a locked phone. Its words are in the language of the app. */
abstract class QuickTile internal constructor(private val word: Int) : TileService() {
    internal val scope = MainScope()
    internal val part by lazy { AlertPart.get(this) }

    override fun onStartListening() {
        say(null)
        // A process that has just been started learns the language and the state of this phone a moment later.
        scope.launch {
            part.core.awaitReady()
            say(null)
        }
    }

    /** Says so under the name. It can be touched all the same: perhaps the phone has not heard yet that it is on again. */
    internal open val isOff get() = part.standing() == Standing.Off

    /** A word under the name, or none. [lit]: it has just done something. */
    internal fun say(more: String?, lit: Boolean = false) {
        val tile = qsTile ?: return
        val texts = part.core.localized(this)
        tile.label = texts.getString(word)
        tile.state = if (lit) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        if (Build.VERSION.SDK_INT >= 29) tile.subtitle = more ?: if (isOff) texts.getString(R.string.fb_alert_off_word) else null
        tile.updateTile()
    }

    /** Above the lock screen, too. */
    @SuppressLint("StartActivityAndCollapseDeprecated")
    internal fun openSos() {
        if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(SosActivity.pending(this))
        else @Suppress("DEPRECATION") startActivityAndCollapse(SosActivity.intent(this))
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }
}

/** Opens the button that has to be held: a tile is touched too easily for an SOS. */
class SosTile : QuickTile(R.string.fb_alert_sos_word) {
    override fun onClick() = openSos()
}

/** Starts a silent SOS. Nothing on the phone shows that it has, not even the tile. */
class SilentSosTile : QuickTile(R.string.fb_alert_tile_silent) {
    override fun onClick() {
        // Goes on when the tile is gone.
        part.core.scope.launch { if (!part.startSilent()) scope.launch { openSos() } }
    }
}

/** "I'm OK" for the family. */
class OkTile : QuickTile(R.string.fb_alert_ok) {
    override val isOff get() = part.core.isSignedIn && !part.canSayOk()

    override fun onClick() {
        say(part.core.localized(this).getString(R.string.fb_alert_sos_sending))
        part.core.scope.launch {
            val said = part.sayOk()
            scope.launch {
                if (said != null) {
                    say(said.words, lit = said.told)
                    delay(SHOWN_MS)
                }
                say(null)
            }
            // A small tile has no room for words: when it lights up that says enough, everything else has to be said.
            if (said?.told == false) part.toast(said.words)
        }
    }

    private companion object {
        const val SHOWN_MS = 5000L
    }
}
