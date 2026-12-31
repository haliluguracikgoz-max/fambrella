package online.fambrella.wear.tile

import android.content.ComponentName
import android.content.Intent
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.DeviceParametersBuilders.DEVICE_PLATFORM_WEAR_OS
import androidx.wear.protolayout.DeviceParametersBuilders.DeviceParameters
import androidx.wear.protolayout.DeviceParametersBuilders.SCREEN_SHAPE_ROUND
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.StateBuilders
import androidx.wear.protolayout.expression.VersionBuilders.VersionInfo
import androidx.wear.tiles.RequestBuilders.ResourcesRequest
import androidx.wear.tiles.RequestBuilders.TileRequest
import androidx.wear.tiles.TileBuilders.Tile
import androidx.wear.tiles.TileService
import androidx.wear.tiles.connection.DefaultTileClient
import com.google.common.util.concurrent.ListenableFuture
import online.fambrella.wear.fake.FakeApp
import online.fambrella.wear.fake.Scene
import online.fambrella.wear.ui.MainActivity
import online.fambrella.wear.ui.Tap
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Asks for the tile the way the system does. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [37], application = FakeApp::class)
class FamilyTileTest {
    private val app: FakeApp = ApplicationProvider.getApplicationContext()

    private val device = DeviceParameters.Builder()
        .setScreenWidthDp(192).setScreenHeightDp(192).setScreenDensity(2f).setScreenShape(SCREEN_SHAPE_ROUND)
        .setDevicePlatform(DEVICE_PLATFORM_WEAR_OS).setFontScale(1f)
        .setRendererSchemaVersion(VersionInfo.Builder().setMajor(1).setMinor(500).build())
        .build()

    private val system: DefaultTileClient by lazy {
        val intent = Intent(TileService.ACTION_BIND_TILE_PROVIDER).setClass(app, FamilyTile::class.java)
        val service = Robolectric.buildService(FamilyTile::class.java, intent).create().get()
        val name = ComponentName(app, FamilyTile::class.java)
        shadowOf(app).setComponentNameAndServiceForBindServiceForIntent(intent, name, service.onBind(intent))
        DefaultTileClient(app, name, Runnable::run)
    }

    /** [tapped]: what the system says was tapped last. */
    private fun tile(tapped: String = ""): Tile {
        // Only the system can say this, so its side of the library is not open to us.
        val proto = Class.forName("androidx.wear.protolayout.proto.StateProto\$State")
        val builder = proto.getMethod("newBuilder").invoke(null)!!
        builder.javaClass.getMethod("setLastClickableId", String::class.java).invoke(builder, tapped)
        val said = builder.javaClass.getMethod("build").invoke(builder)
        val state = StateBuilders.State::class.java.getMethod("fromProto", proto).invoke(null, said) as StateBuilders.State
        assertEquals(tapped, state.lastClickableId)
        return system.requestTile(TileRequest.Builder().setTileId(7).setDeviceConfiguration(device).setCurrentState(state).build()).come()
    }

    private fun play(scene: Scene) {
        app.play(scene, "tr")
        shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(1))
        app.phone.heard.clear()
    }

    /** What the buttons of a tile start, as far as they carry something along: extra by name. */
    private fun Tile.starts(): List<Map<String, String>> {
        val found = mutableListOf<Map<String, String>>()
        fun look(click: ModifiersBuilders.Clickable?) {
            val activity = (click?.onClick as? ActionBuilders.LaunchAction)?.androidActivity ?: return
            assertEquals(MainActivity::class.java.name, activity.className)
            found += activity.keyToExtraMapping.mapValues { (_, extra) ->
                when (extra) {
                    is ActionBuilders.AndroidStringExtra -> extra.value
                    is ActionBuilders.AndroidBooleanExtra -> "${extra.value}"
                    else -> "?"
                }
            }
        }
        fun walk(element: LayoutElementBuilders.LayoutElement?) {
            when (element) {
                is LayoutElementBuilders.Box -> { look(element.modifiers?.clickable); element.contents.forEach(::walk) }
                is LayoutElementBuilders.Column -> { look(element.modifiers?.clickable); element.contents.forEach(::walk) }
                is LayoutElementBuilders.Row -> { look(element.modifiers?.clickable); element.contents.forEach(::walk) }
                else -> Unit
            }
        }
        walk(tileTimeline!!.timelineEntries.single().layout!!.root)
        return found.filter { it.isNotEmpty() }
    }

    @Test
    fun `the tile sends nothing, whatever was tapped last and however often it is drawn`() {
        for (scene in listOf(Scene.FINE, Scene.QUESTION, Scene.SIGNED_OUT, Scene.OFF)) {
            play(scene)
            // Also the words that an older version gave to its buttons.
            for (tapped in listOf("ok", "ok", "open", "install", "OK", "OPEN")) tile(tapped)
            shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(2))
            assertEquals("$scene", emptyList<Pair<String, String>>(), app.phone.heard)
        }
    }

    @Test
    fun `every button leads into the app and says what was tapped`() {
        val key = Tap.key(app)
        fun tap(what: Tap) = mapOf(Tap.WHAT to what.name, Tap.KEY to key)
        val sos = mapOf(MainActivity.EXTRA_SOS to "true")
        val wanted = mapOf(
            Scene.FINE to setOf(tap(Tap.OK), sos), Scene.QUESTION to setOf(tap(Tap.OK), sos),
            Scene.SIGNED_OUT to setOf(tap(Tap.OPEN)), Scene.NO_APP to setOf(tap(Tap.INSTALL)),
            Scene.OFF to setOf(tap(Tap.OPEN), sos), Scene.CLOSED to setOf(tap(Tap.OPEN), tap(Tap.CALL)),
        )
        for ((scene, buttons) in wanted) {
            play(scene)
            assertEquals("$scene", buttons, tile().starts().toSet())
        }
    }

    @Test
    fun `the umbrella on the button also reaches watches that ask for pictures separately`() {
        app.play(Scene.FINE, "tr")
        val tile = tile()
        val pictures = system.requestTileResourcesAsync(
            ResourcesRequest.Builder().setTileId(7).setDeviceConfiguration(device).setVersion(tile.resourcesVersion).build(),
        ).come()
        assertEquals(1, pictures.idToImageMapping.size)
        val layout = tile.tileTimeline.toString()
        assertEquals("and under the name the layout uses", true, pictures.idToImageMapping.keys.single() in layout)
    }

    private fun <T> ListenableFuture<T>.come(): T {
        repeat(200) {
            if (isDone) return get()
            shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(20))
        }
        throw AssertionError("The tile gives no answer")
    }
}
