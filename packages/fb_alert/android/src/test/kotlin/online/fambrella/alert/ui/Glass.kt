package online.fambrella.alert.ui

import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.view.View.MeasureSpec
import java.io.File
import java.util.Locale
import kotlin.math.roundToInt
import org.robolectric.RuntimeEnvironment

/** A phone on which a screen is looked at: language, theme, text size and size of the screen. */
internal class Glass(
    val lang: String = "tr",
    dark: Boolean = false,
    textScale: Float = 1f,
    private val width: Int = 360,
    private val height: Int = 800,
) {
    val context: Context = RuntimeEnvironment.getApplication().createConfigurationContext(
        Configuration(RuntimeEnvironment.getApplication().resources.configuration).apply {
            setLocale(Locale.forLanguageTag(lang))
            setLayoutDirection(Locale.forLanguageTag(lang))
            uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or if (dark) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
            fontScale = textScale
            densityDpi = 320
            screenWidthDp = this@Glass.width
            screenHeightDp = this@Glass.height
        },
    )
    val look = Look(context)
    val rtl = lang == "ar"

    /** Lays a view out as large as the screen. */
    fun <T : View> hold(view: T): T {
        val w = (width * 2f).roundToInt()
        val h = (height * 2f).roundToInt()
        view.layoutDirection = if (rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
        // Twice, as on a phone: the layout direction reaches the children with the first pass.
        repeat(2) {
            view.measure(MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY))
            view.layout(0, 0, w, h)
        }
        return view
    }

    fun photograph(view: View, name: String) {
        val picture = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(picture))
        val file = File(System.getProperty("fb.shots") ?: "build/shots", "$name.png")
        file.parentFile?.mkdirs()
        file.outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
