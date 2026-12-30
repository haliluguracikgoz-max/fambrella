package online.fambrella.wear.tile

import android.content.ComponentName
import androidx.wear.protolayout.material3.MaterialScope
import androidx.wear.tiles.Material3TileService
import androidx.wear.tiles.RequestBuilders.TileRequest
import androidx.wear.tiles.TileBuilders.Tile
import androidx.wear.tiles.tile
import androidx.wear.tiles.timeline
import androidx.wear.tiles.timelineEntry
import kotlin.time.Duration.Companion.milliseconds
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.wear.app
import online.fambrella.wear.core.Ask
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.STALE_AFTER
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.core.staleSince
import online.fambrella.wear.core.updatedAt
import online.fambrella.wear.openStoreOnPhone
import online.fambrella.wear.text.inLanguage
import online.fambrella.wear.ui.MainActivity

/** The family at a glance, "İyiyim" with one tap, and the way to the SOS. */
class FamilyTile : Material3TileService(allowDynamicTheme = false, defaultColorScheme = tileColors) {

    override suspend fun MaterialScope.tileResponse(requestParams: TileRequest): Tile {
        val core = app.core
        when (requestParams.currentState.lastClickableId) {
            TileTap.OK -> {
                core.on(if (core.state.value.question != null) Event.AnswerQuestion(help = false) else Event.SayOk)
                // Mostly the answer is there at once, and the tile need not say "Gönderiliyor" at all.
                withTimeoutOrNull(QUICK) { core.state.first { !it.sayingOk } }
            }
            TileTap.OPEN_ON_PHONE -> core.on(Event.Open("fambrella://home"))
            TileTap.INSTALL -> openStoreOnPhone(this@FamilyTile)
        }
        val state = core.state.value
        val now = System.currentTimeMillis()
        val words = this@FamilyTile.inLanguage(state.summary?.lang).resources
        val main = ComponentName(this@FamilyTile, MainActivity::class.java)
        val layout = familyTile(state, now, words, main)
        // Older watches ask for the pictures of a tile separately, and get none when it has no version of its own.
        return tile(timeline(timelineEntry(layout)), freshness = freshFor(state, now).milliseconds, resourcesVersion = "1")
    }

    /** The age on the tile grows although nothing happens, and the first time it shows is known in advance. */
    private fun freshFor(state: WatchState, now: Long): Long {
        val updated = state.updatedAt ?: return 0
        return when {
            state.staleSince(now) == null -> (updated + STALE_AFTER - now).coerceAtLeast(60_000)
            now - updated < 60 * 60_000 -> 5 * 60_000
            else -> 30 * 60_000
        }
    }

    private companion object {
        const val QUICK = 900L
    }
}

/** What a tap on the tile can ask for. The system hands the word back with the next request. */
object TileTap {
    const val OK = "ok"
    const val OPEN_ON_PHONE = "open"
    const val INSTALL = "install"
    const val APP = "app"
    const val SOS = "sos"
}

internal val WatchState.sayingOk: Boolean get() = isBusy { it == Ask.SayOk || it is Ask.AnswerQuestion }
