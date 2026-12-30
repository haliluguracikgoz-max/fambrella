package online.fambrella.wear.tile

import android.content.ComponentName
import android.content.Intent
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import androidx.wear.protolayout.DeviceParametersBuilders.DEVICE_PLATFORM_WEAR_OS
import androidx.wear.protolayout.DeviceParametersBuilders.DeviceParameters
import androidx.wear.protolayout.DeviceParametersBuilders.SCREEN_SHAPE_ROUND
import androidx.wear.protolayout.expression.VersionBuilders.VersionInfo
import androidx.wear.tiles.RequestBuilders.ResourcesRequest
import androidx.wear.tiles.RequestBuilders.TileRequest
import androidx.wear.tiles.TileService
import androidx.wear.tiles.connection.DefaultTileClient
import com.google.common.util.concurrent.ListenableFuture
import online.fambrella.wear.fake.FakeApp
import online.fambrella.wear.fake.Scene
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

    @Test
    fun `the umbrella on the button also reaches watches that ask for pictures separately`() {
        app.play(Scene.FINE, "tr")
        val intent = Intent(TileService.ACTION_BIND_TILE_PROVIDER).setClass(app, FamilyTile::class.java)
        val service = Robolectric.buildService(FamilyTile::class.java, intent).create().get()
        val name = ComponentName(app, FamilyTile::class.java)
        shadowOf(app).setComponentNameAndServiceForBindServiceForIntent(intent, name, service.onBind(intent))
        val system = DefaultTileClient(app, name, Runnable::run)

        val tile = system.requestTile(TileRequest.Builder().setTileId(7).setDeviceConfiguration(device).build()).come()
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
