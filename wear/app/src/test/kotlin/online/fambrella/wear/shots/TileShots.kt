package online.fambrella.wear.shots

import android.app.Application
import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import android.os.Looper
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.test.core.app.ApplicationProvider
import androidx.wear.protolayout.DeviceParametersBuilders.DEVICE_PLATFORM_WEAR_OS
import androidx.wear.protolayout.DeviceParametersBuilders.DeviceParameters
import androidx.wear.protolayout.DeviceParametersBuilders.SCREEN_SHAPE_RECT
import androidx.wear.protolayout.DeviceParametersBuilders.SCREEN_SHAPE_ROUND
import androidx.wear.protolayout.LayoutElementBuilders.Layout
import androidx.wear.protolayout.ProtoLayoutScope
import androidx.wear.protolayout.expression.VersionBuilders.VersionInfo
import androidx.wear.protolayout.material3.materialScopeWithResources
import androidx.wear.tiles.renderer.TileRenderer
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.rendering.ComplicationDrawable
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import java.io.File
import java.time.Instant
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.SosState
import online.fambrella.wear.core.Ask
import online.fambrella.wear.core.Emergency
import online.fambrella.wear.core.Notice
import online.fambrella.wear.core.NoticeKind
import online.fambrella.wear.core.Phone
import online.fambrella.wear.core.Request
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.fake.Samples
import online.fambrella.wear.fake.Scene
import online.fambrella.wear.text.inLanguage
import online.fambrella.wear.tile.Ways
import online.fambrella.wear.tile.familyTile
import online.fambrella.wear.tile.tileColors
import online.fambrella.wear.watchface.complication
import online.fambrella.wear.watchface.glance
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.Robolectric
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Pictures of the tile and the complication in every state they can show. */
@RunWith(ParameterizedRobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [37], application = Application::class)
class TileShots(private val glass: Glass) {
    private val context: Context get() = ApplicationProvider.getApplicationContext()

    @Test
    fun tiles() {
        RuntimeEnvironment.setQualifiers(glass.qualifiers)
        RuntimeEnvironment.setFontScale(glass.fontScale)
        for (lang in glass.languages) for ((name, state) in states(lang)) draw(name, lang, state)
        // What the watch shows where tiles are chosen: res/drawable*-nodpi/tile_preview.png is made from these.
        if (glass == Glass.LARGE) for (lang in Glass.SMALL.languages) draw("preview", lang, stateOf(Scene.FINE, lang))
    }

    private fun states(lang: String): Map<String, WatchState> {
        val fine = stateOf(Scene.FINE, lang)
        val call = Emergency("s", SosKind.SOS, NOW, "r", left = true)
        val people = Samples(lang, NOW).mine("s", SosKind.SOS, 4).people
        val running = call.copy(acceptedAt = NOW, state = SosState.SENT, people = people)
        val longNames = if (lang !in setOf("tr", "de")) emptyMap() else mapOf(
            "long" to stateOf(Scene.TROUBLE, lang, longNames = true),
            "long-sos" to stateOf(Scene.SOS, lang, longNames = true),
            "long-question" to stateOf(Scene.QUESTION, lang, longNames = true),
            "long-sos-running" to
                stateOf(Scene.FINE, lang, longNames = true).copy(emergency = running.copy(people = people.map { it.withLongNames() })),
        )
        return longNames + mapOf(
            "fine" to fine,
            "trouble" to stateOf(Scene.TROUBLE, lang),
            "sos" to stateOf(Scene.SOS, lang),
            "question" to stateOf(Scene.QUESTION, lang),
            "question-auto" to stateOf(Scene.WONDERING, lang),
            "paused" to stateOf(Scene.PAUSED, lang),
            "sending" to fine.copy(requests = listOf(Request("r", Ask.SayOk, NOW + 1))),
            "sent" to fine.copy(notice = Notice(NoticeKind.OK_SENT, NOW)),
            "sent-later" to fine.copy(notice = Notice(NoticeKind.OK_SENT, NOW, Samples(lang, NOW).offline)),
            "off" to stateOf(Scene.OFF, lang),
            "off-closed" to stateOf(Scene.CLOSED, lang),
            "off-alert" to stateOf(Scene.OFF, lang).copy(alerts = stateOf(Scene.SOS, lang).alerts),
            "off-sos-running" to stateOf(Scene.OFF, lang).copy(emergency = running),
            "member-off" to stateOf(Scene.MEMBER_OFF, lang),
            "failed" to fine.copy(notice = Notice(NoticeKind.NO_PHONE, NOW)),
            "old" to stateOf(Scene.AWAY, lang),
            "alert" to stateOf(Scene.HELP, lang),
            "alert-gone" to goneWithoutAWord(lang),
            "sos-waiting" to fine.copy(phone = Phone.AWAY, emergency = call.copy(left = false)),
            "sos-running" to fine.copy(emergency = running),
            "signed-out" to stateOf(Scene.SIGNED_OUT, lang),
            "no-app" to stateOf(Scene.NO_APP, lang),
            "away-new" to stateOf(Scene.AWAY_NEW, lang),
            "nothing" to stateOf(Scene.NOTHING, lang),
        )
    }

    @OptIn(ExperimentalRoborazziApi::class)
    private fun draw(name: String, lang: String, state: WatchState) {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup()
        val frame = FrameLayout(activity.get()).apply { setBackgroundColor(Color.BLACK) }
        activity.get().setContentView(frame)
        val device = DeviceParameters.Builder()
            .setScreenWidthDp(glass.side).setScreenHeightDp(glass.side)
            .setScreenDensity(context.resources.displayMetrics.density)
            .setScreenShape(if (glass.round) SCREEN_SHAPE_ROUND else SCREEN_SHAPE_RECT)
            .setDevicePlatform(DEVICE_PLATFORM_WEAR_OS)
            .setFontScale(glass.fontScale)
            .setRendererSchemaVersion(VersionInfo.Builder().setMajor(1).setMinor(500).build())
            .build()
        val images = ProtoLayoutScope()
        val words = context.inLanguage(lang).resources
        val layout = materialScopeWithResources(context, images, device, allowDynamicTheme = false, defaultColorScheme = tileColors) {
            familyTile(state, NOW, words, Ways(ComponentName(context, "Main"), "key"))
        }
        val drawn = TileRenderer.Builder(activity.get(), Runnable::run) {}.build()
            .inflateAsync(Layout.fromLayoutElement(layout), images.collectResources(), frame)
        while (!drawn.isDone) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        shadowOf(Looper.getMainLooper()).idle()
        frame.captureRoboImage(
            "build/shots/tile-$name-1/$lang-${glass.label}.png",
            RoborazziOptions(recordOptions = RoborazziOptions.RecordOptions(applyDeviceCrop = true)),
        )
        activity.close()
    }

    @Test
    fun watchFace() {
        if (glass != Glass.LARGE) return
        RuntimeEnvironment.setQualifiers(glass.qualifiers)
        val scenes = listOf(
            Scene.FINE to false, Scene.TROUBLE to false, Scene.SOS to false, Scene.SILENT_SOS to false, Scene.HELP to false,
            Scene.SIGNED_OUT to false, Scene.OFF to false, Scene.MEMBER_OFF to false, Scene.SOS to true,
        )
        for (lang in listOf("tr", "de", "ar", "fr")) for ((scene, longNames) in scenes) {
            val glance = glance(stateOf(scene, lang, longNames), NOW, context.inLanguage(lang).resources)
            for (type in listOf(ComplicationType.SHORT_TEXT, ComplicationType.LONG_TEXT, ComplicationType.RANGED_VALUE)) {
                val wide = type == ComplicationType.LONG_TEXT
                val picture = Bitmap.createBitmap(if (wide) 330 else 130, 130, Bitmap.Config.ARGB_8888)
                val drawable = ComplicationDrawable(context)
                drawable.setComplicationData(complication(context, type, glance, null)!!, loadDrawablesAsync = false)
                drawable.bounds = Rect(15, 15, picture.width - 15, 115)
                drawable.currentTime = Instant.ofEpochMilli(NOW)
                drawable.draw(Canvas(picture).apply { drawColor(Color.BLACK) })
                val file = File("build/shots/complication-${type.name.lowercase()}-1/$lang-${scene.name.lowercase()}${if (longNames) "-long" else ""}.png")
                file.parentFile!!.mkdirs()
                file.outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
            }
        }
    }

    companion object {
        @JvmStatic
        @ParameterizedRobolectricTestRunner.Parameters(name = "{0}")
        fun glasses() = Glass.entries.toList()
    }
}
