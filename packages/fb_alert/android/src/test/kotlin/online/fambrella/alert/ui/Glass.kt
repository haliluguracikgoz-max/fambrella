package online.fambrella.alert.ui

import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.view.View.MeasureSpec
import android.view.ViewGroup
import android.widget.TextView
import java.io.File
import java.text.BreakIterator
import java.util.Locale
import kotlin.math.roundToInt
import kotlin.test.assertEquals
import kotlin.test.assertTrue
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
            // As the core does it: Arabic with the digits of the west.
            val locale = Locale.forLanguageTag(if (lang == "ar") "ar-u-nu-latn" else lang)
            setLocale(locale)
            setLayoutDirection(locale)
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

    /**
     * Looks whether everything on the screen can be read and pressed: nothing outside or cut off, nothing above something
     * else, and every button as wide as the column and high enough for a thumb.
     */
    fun check(view: ViewGroup, name: String, mayOverlap: (View) -> Boolean = { false }) {
        val children = (0 until view.childCount).map(view::getChildAt).filter { it.visibility == View.VISIBLE && it.height > 0 }
        for (child in children) {
            assertTrue(child.left >= 0 && child.right <= view.width && child.top >= 0 && child.bottom <= view.height, "$name: outside")
            if (child.isClickable) assertTrue(child.height >= look.px(if (child is FaceView) 20f else 48f), "$name: too small to press")
            if (child is WideButton) assertEquals(minOf(view.width - look.px(40f), look.px(440f)), child.width, "$name: not over the whole width")
            words(child, name)
        }
        for ((above, below) in children.filterNot(mayOverlap).sortedBy { it.top }.zipWithNext()) assertTrue(above.bottom <= below.top, "$name: overlaps")
    }

    /** No text is cut off, and no word is broken. */
    fun words(view: View, name: String) {
        for (text in texts(view)) {
            val layout = text.layout ?: continue
            assertTrue(layout.height <= text.height, "$name: cut off: ${text.text}")
            val places = BreakIterator.getLineInstance(look.locale).apply { setText(text.text.toString()) }
            for (line in 0 until layout.lineCount - 1) assertTrue(places.isBoundary(layout.getLineEnd(line)), "$name: broken: ${text.text}")
        }
    }

    private fun texts(view: View): List<TextView> = when (view) {
        is TextView -> listOf(view)
        is ViewGroup -> (0 until view.childCount).flatMap { texts(view.getChildAt(it)) }
        else -> emptyList()
    }

    fun photograph(view: View, name: String) {
        val picture = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(picture))
        val file = File(System.getProperty("fb.shots") ?: "build/shots", "$name.png")
        file.parentFile?.mkdirs()
        file.outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
