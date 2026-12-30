package online.fambrella.widget

import android.content.Context
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.Typeface
import android.graphics.fonts.Font
import android.graphics.fonts.FontFamily
import android.os.Build
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import android.text.TextUtils
import android.util.TypedValue
import android.view.View
import androidx.annotation.ColorRes
import androidx.annotation.DrawableRes
import kotlin.math.ceil
import kotlin.math.min
import kotlin.math.roundToInt
import online.fambrella.core.R as CoreR

/**
 * The colours of one theme. A widget is drawn once for the light and once for the dark theme, and the launcher shows
 * the right one, because it can change the theme while this app is not running.
 */
internal class Palette(context: Context, val dark: Boolean) {
    private val themed = context.createConfigurationContext(Configuration(context.resources.configuration).apply {
        uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or
            if (dark) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
    })

    val ink = of(R.color.fb_widget_ink)
    val inkSoft = of(R.color.fb_widget_ink_soft)
    val calm = of(R.color.fb_widget_calm)
    val edge = of(R.color.fb_widget_edge)
    val onAction = of(R.color.fb_widget_on_action)
    val sun = of(R.color.fb_widget_sun)
    val onSun = of(R.color.fb_widget_on_sun)
    val canopy = of(R.color.fb_widget_canopy)
    val onCanopy = of(R.color.fb_widget_on_canopy)
    val sos = of(R.color.fb_widget_sos_red)
    val onSos = of(R.color.fb_widget_on_sos)
    val sosText = of(R.color.fb_widget_sos_text)
    val safe = of(R.color.fb_widget_safe)
    val onSafe = of(R.color.fb_widget_on_safe)

    private fun of(@ColorRes id: Int) = themed.getColor(id)
}

/** This colour with some transparency. */
internal fun Int.alpha(share: Float): Int = Color.argb((Color.alpha(this) * share).roundToInt(), Color.red(this), Color.green(this), Color.blue(this))

/** This colour with [share] of [other] laid over it. */
internal fun Int.over(other: Int, share: Float): Int {
    fun mix(a: Int, b: Int) = (a + (b - a) * share).roundToInt()
    return Color.rgb(mix(Color.red(this), Color.red(other)), mix(Color.green(this), Color.green(other)), mix(Color.blue(this), Color.blue(other)))
}

/** The type of the brand in the sizes of the widgets. */
internal enum class Role(val weight: Int, val size: Float, val line: Float, val grows: Boolean = true) {
    /** What stands in the place of the whole family. */
    Title(600, 17f, 24f),
    /** The words on a button and the first line under a face. */
    Label(600, 15f, 20f),
    /** The same where a longer word has to fit. */
    Small(600, 13f, 18f),
    /** The same where that is still too long because the phone shows large text. */
    Least(600, 13f, 18f, grows = false),
    /** Everything else. Nothing in the product is smaller than this. */
    Caption(500, 13f, 18f),
}

/**
 * Fonts and measures of one widget. The words grow with the text size of the phone up to 1.15, because the place of a
 * widget does not grow with them; the app itself follows it all the way.
 */
internal class Type(private val context: Context, val rtl: Boolean) {
    private val metrics = context.resources.displayMetrics
    val density = metrics.density
    private val arabic = context.resources.configuration.locales[0].language == "ar"
    private val faces = mutableMapOf<Pair<Int, Boolean>, Typeface>()

    fun dp(value: Float): Float = value * density

    fun sp(value: Float): Float = min(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, value, metrics), dp(value) * 1.15f)

    /** Height of one line. Arabic letters reach higher and lower and get more room. */
    fun line(role: Role, grow: Float = 1f): Float = size(role, role.line * grow) + if (arabic) dp(2f * grow) else 0f

    private fun size(role: Role, value: Float) = if (role.grows) sp(value) else min(sp(value), dp(value))

    /** Whether a text has room in one line. */
    fun fits(text: String, role: Role, grow: Float, room: Float): Boolean = paint(role, 0, grow, text).measureText(text) <= room

    fun paint(role: Role, color: Int, grow: Float = 1f, text: String = ""): TextPaint = paint(role.weight, size(role, role.size * grow), color, text)

    fun paint(weight: Int, px: Float, color: Int, text: String = ""): TextPaint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = face(weight, text)
        textSize = px
        this.color = color
        fontFeatureSettings = "tnum"
        textLocale = context.resources.configuration.locales[0]
    }

    /** Figtree for everything it knows, IBM Plex Sans Arabic for Arabic letters, wherever they turn up. */
    private fun face(weight: Int, text: String): Typeface {
        val plexFirst = Build.VERSION.SDK_INT < 29 && (if (text.isEmpty()) arabic else text.any { it in '\u0600'..'\u06FF' })
        return faces.getOrPut(weight to plexFirst) {
            val latin = when (weight) { 700 -> CoreR.font.fb_figtree_bold; 600 -> CoreR.font.fb_figtree_semibold; else -> CoreR.font.fb_figtree_medium }
            val plex = when (weight) { 700 -> CoreR.font.fb_plex_arabic_bold; 600 -> CoreR.font.fb_plex_arabic_semibold; else -> CoreR.font.fb_plex_arabic_medium }
            if (Build.VERSION.SDK_INT >= 29) {
                fun family(id: Int) = FontFamily.Builder(Font.Builder(context.resources, id).setWeight(weight).build()).build()
                Typeface.CustomFallbackBuilder(family(latin)).addCustomFallback(family(plex)).setSystemFallback("sans-serif").build()
            } else {
                context.resources.getFont(if (plexFirst) plex else latin)
            }
        }
    }

    /** Draws a short text around a point. A number that stands for itself has narrow figures, unlike a time. */
    fun centred(canvas: Canvas, text: String, weight: Int, px: Float, x: Float, y: Float, color: Int) {
        val paint = paint(weight, px, color, text).apply { fontFeatureSettings = null }
        canvas.drawText(text, x - paint.measureText(text) / 2, y - (paint.fontMetrics.ascent + paint.fontMetrics.descent) / 2, paint)
    }

    /** Draws an icon in one colour. */
    fun icon(canvas: Canvas, @DrawableRes id: Int, left: Float, top: Float, size: Float, color: Int) {
        val icon = context.getDrawable(id)!!.mutate()
        icon.layoutDirection = if (rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
        icon.colorFilter = PorterDuffColorFilter(color, PorterDuff.Mode.SRC_IN)
        icon.setBounds(0, 0, ceil(size).toInt(), ceil(size).toInt())
        val saved = canvas.save()
        canvas.translate(left, top)
        canvas.scale(size / ceil(size), size / ceil(size))
        icon.draw(canvas)
        canvas.restoreToCount(saved)
    }
}

/** A text in its final lines: measured, wrapped only between words, and shortened with dots as the last resort. */
internal class TextBlock(text: String, paint: TextPaint, private val lineHeight: Float, room: Float, maxLines: Int, align: Layout.Alignment = Layout.Alignment.ALIGN_CENTER) {
    private val layout: StaticLayout = StaticLayout.Builder.obtain(text, 0, text.length, paint, room.toInt().coerceAtLeast(1))
        .setAlignment(align)
        .setIncludePad(false)
        .setTextDirection(TextDirectionHeuristics.FIRSTSTRONG_LTR)
        .setMaxLines(maxLines)
        .setBreakStrategy(Layout.BREAK_STRATEGY_BALANCED)
        .setEllipsize(TextUtils.TruncateAt.END)
        .setLineSpacing(lineHeight - (paint.fontMetrics.descent - paint.fontMetrics.ascent), 1f)
        .build()
    val room: Int = layout.width
    private val own = paint.fontMetrics.descent - paint.fontMetrics.ascent
    val lines: Int = layout.lineCount
    val height: Float = lines * lineHeight
    val width: Float = (0 until lines).maxOf { layout.getLineWidth(it) }
    /** False when letters are missing or a word had to be broken. */
    val whole: Boolean = (0 until lines).all { layout.getEllipsisCount(it) == 0 } && layout.getLineEnd(lines - 1) == text.length &&
        (0 until lines - 1).all { text[layout.getLineEnd(it) - 1].isWhitespace() }

    fun draw(canvas: Canvas, left: Float, top: Float) {
        val saved = canvas.save()
        canvas.translate(left, top + (lineHeight - own) / 2)
        layout.draw(canvas)
        canvas.restoreToCount(saved)
    }
}
