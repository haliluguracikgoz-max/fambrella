package online.fambrella.wear.tile

import android.content.ComponentName
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ActionBuilders.Action
import androidx.wear.protolayout.material3.MaterialScope
import androidx.wear.tiles.Material3TileService
import androidx.wear.tiles.RequestBuilders.TileRequest
import androidx.wear.tiles.TileBuilders.Tile
import androidx.wear.tiles.tile
import androidx.wear.tiles.timeline
import androidx.wear.tiles.timelineEntry
import kotlin.time.Duration.Companion.milliseconds
import online.fambrella.wear.app
import online.fambrella.wear.core.STALE_AFTER
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.core.staleSince
import online.fambrella.wear.core.updatedAt
import online.fambrella.wear.text.inLanguage
import online.fambrella.wear.ui.MainActivity
import online.fambrella.wear.ui.Tap

/** The family at a glance, "İyiyim" with one tap, and the way to the SOS. */
class FamilyTile : Material3TileService(allowDynamicTheme = false, defaultColorScheme = tileColors) {

    /**
     * Only draws. What was tapped last also comes along with every request, but nobody promises that it comes only once, and an
     * "İyiyim" that nobody pressed must never go out. So every tap leads through the app, see [Tap].
     */
    override suspend fun MaterialScope.tileResponse(requestParams: TileRequest): Tile {
        val state = app.core.state.value
        val now = app.time()
        val words = this@FamilyTile.inLanguage(state.summary?.lang).resources
        val ways = Ways(ComponentName(this@FamilyTile, MainActivity::class.java), Tap.key(this@FamilyTile))
        val layout = familyTile(state, now, words, ways)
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
}

/** Where the buttons of the tile lead: into the app, each with what was tapped. */
internal class Ways(private val main: ComponentName, private val key: String) {
    val app: Action get() = ActionBuilders.launchAction(main)
    val sos: Action get() = ActionBuilders.launchAction(main, mapOf(MainActivity.EXTRA_SOS to ActionBuilders.booleanExtra(true)))

    fun to(tap: Tap): Action =
        ActionBuilders.launchAction(main, mapOf(Tap.WHAT to ActionBuilders.stringExtra(tap.name), Tap.KEY to ActionBuilders.stringExtra(key)))
}
