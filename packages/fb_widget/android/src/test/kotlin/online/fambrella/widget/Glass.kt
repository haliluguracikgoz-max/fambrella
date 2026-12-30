package online.fambrella.widget

import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.util.DisplayMetrics
import android.view.View
import android.view.View.MeasureSpec
import android.widget.FrameLayout
import android.widget.RemoteViews
import java.time.ZoneId
import java.util.Locale
import kotlin.math.roundToInt
import kotlinx.coroutines.runBlocking
import online.fambrella.core.Face
import org.robolectric.RuntimeEnvironment

/** A phone on which a widget is looked at: language, theme, text size and how dense its screen is. */
internal class Glass(val lang: String = "tr", val dark: Boolean = false, val textScale: Float = 1f, val dpi: Int = 420) {
    val context: Context = RuntimeEnvironment.getApplication().createConfigurationContext(
        Configuration(RuntimeEnvironment.getApplication().resources.configuration).apply {
            setLocale(Locale.forLanguageTag(lang))
            setLayoutDirection(Locale.forLanguageTag(lang))
            uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or if (dark) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
            fontScale = textScale
            densityDpi = dpi
        },
    )
    val density = dpi / DisplayMetrics.DENSITY_DEFAULT.toFloat()
    val words = Words(context, ZoneId.of("Europe/Istanbul"))
    val scenes = Scenes(words)
    val views = WidgetViews(context, words, NoTaps, ::face)

    fun px(dp: Float) = (dp * density).roundToInt()

    fun family(facts: Facts, width: Float, height: Float): RemoteViews =
        draw(scenes.family(facts, Clockwork(facts.now)), width, height)

    fun sos(facts: Facts, width: Float, height: Float): RemoteViews = draw(scenes.sos(facts), width, height)

    fun ok(facts: Facts, width: Float, height: Float): RemoteViews = draw(scenes.ok(facts, Clockwork(facts.now)), width, height)

    private fun draw(scene: Scene, width: Float, height: Float): RemoteViews = runBlocking { views.draw(scene, px(width), px(height)) }

    /** Puts a widget on the glass as a launcher does, in the theme of this phone. */
    fun show(widget: RemoteViews, width: Float, height: Float): View {
        val host = FrameLayout(context)
        val view = widget.apply(context, host)
        host.addView(view, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        host.layoutDirection = View.LAYOUT_DIRECTION_LTR
        host.measure(MeasureSpec.makeMeasureSpec(px(width), MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(px(height), MeasureSpec.EXACTLY))
        host.layout(0, 0, px(width), px(height))
        return host
    }

    fun photograph(view: View): Bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { view.draw(Canvas(it)) }

    /** Initials, as `fb_core` draws them when there is no photo. */
    private fun face(face: Face, size: Int): Bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888).also {
        val canvas = Canvas(it)
        canvas.drawCircle(size / 2f, size / 2f, size / 2f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = TINTS[face.colorIndex.mod(TINTS.size)] })
        val initial = face.name.take(1).uppercase(Locale.forLanguageTag("tr"))
        val paint = Type(context, false).paint(600, size * 0.42f, 0xFF141E33.toInt(), initial)
        canvas.drawText(initial, (size - paint.measureText(initial)) / 2, size / 2f - (paint.fontMetrics.ascent + paint.fontMetrics.descent) / 2, paint)
    }

    private object NoTaps : Taps {
        override fun open(link: String?) = null
        override fun ok() = null
        override fun answer(question: Question, help: Boolean) = null
        override fun sos() = null
    }

    private companion object {
        val TINTS = listOf(0xFFE1C487, 0xFFF4B894, 0xFFFAB1B2, 0xFFEBB3DD, 0xFFCBBDF9, 0xFFACC7FF, 0xFF89D4F1, 0xFF96D9B4).map(Long::toInt)
    }
}
