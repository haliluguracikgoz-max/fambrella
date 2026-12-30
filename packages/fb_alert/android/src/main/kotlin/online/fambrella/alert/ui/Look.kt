package online.fambrella.alert.ui

import android.content.Context
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.fonts.Font
import android.graphics.fonts.FontFamily
import android.os.Build
import android.text.Layout
import android.text.TextPaint
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.TextView
import androidx.core.widget.TextViewCompat
import java.text.BreakIterator
import java.util.Locale
import kotlin.math.roundToInt
import online.fambrella.core.R as CoreR

/** The colours of `docs/DESIGN.md` in the theme of the phone. */
internal class Palette(val dark: Boolean) {
    val ink = of(0xFF141E33, 0xFFF2F4F9)
    val inkSoft = of(0xFF5B6680, 0xFFA3ADC4)
    val ground = of(0xFFF6F7FA, 0xFF0B1220)
    val card = of(0xFFFFFFFF, 0xFF141D30)
    val line = of(0xFFE3E7EF, 0xFF243049)

    /** Behind "+3", the people there is no room for. */
    val others = of(0xFFDEE3ED, 0xFF33405C)
    val action = of(0xFF141E33, 0xFFF2F4F9)
    val onAction = of(0xFFFFFFFF, 0xFF141E33)
    val sos = of(0xFFD4213A, 0xFFFF5D70)
    val onSos = of(0xFFFFFFFF, 0xFF141E33)
    val sosSoft = of(0xFFFDE8EB, 0xFF3B141C)
    val sosText = of(0xFFB81A31, 0xFFFF8A97)
    val safe = of(0xFF0F7B55, 0xFF4FCB9A)
    val sun = SUN
    val onSun = INK

    private fun of(light: Long, night: Long) = (if (dark) night else light).toInt()

    companion object {
        const val SUN = 0xFFFFC42E.toInt()
        const val INK = 0xFF141E33.toInt()

        /** The soft colours of the members, by `colorIndex`. Text on them is always [INK]. */
        private val tints = listOf(0xFFE1C487, 0xFFF4B894, 0xFFFAB1B2, 0xFFEBB3DD, 0xFFCBBDF9, 0xFFACC7FF, 0xFF89D4F1, 0xFF96D9B4)

        fun tint(colorIndex: Int): Int = tints[colorIndex.mod(tints.size)].toInt()
    }
}

/** This colour with some transparency. */
internal fun Int.alpha(share: Float): Int = Color.argb((Color.alpha(this) * share).roundToInt(), Color.red(this), Color.green(this), Color.blue(this))

/** Weight, size, line height and tracking of a text. */
internal enum class Role(val weight: Int, val size: Float, val line: Float, val tracking: Float) {
    /** The minutes that are left: the largest thing on any screen. */
    Clock(600, 96f, 104f, -3f),
    /** The seconds in the ring. */
    Count(600, 88f, 88f, -1.5f),
    /** How long the SOS has been running. */
    Time(600, 64f, 68f, -1.5f),
    Display(600, 34f, 40f, -0.8f),
    Title(600, 26f, 32f, -0.5f),
    Heading(600, 19f, 26f, -0.2f),
    /** A sentence as large as a heading. */
    Sentence(500, 19f, 26f, -0.2f),
    /** What somebody has written for whoever finds them. */
    Note(500, 22f, 28f, 0f),
    Body(500, 16f, 24f, 0f),
    Label(600, 15f, 20f, 0f),
    Caption(500, 13f, 18f, 0f),
}

/** Colours, letters and measures for everything this plugin draws itself. */
internal class Look(val context: Context) {
    private val config = context.resources.configuration
    private val metrics = context.resources.displayMetrics
    private val fonts = mutableMapOf<Int, Typeface>()

    val colors = Palette(config.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES)
    val locale: Locale = config.locales[0]
    private val arabic = locale.language == "ar"

    /** Between two things in one line. */
    val comma: String = if (arabic) "، " else ", "

    fun dp(value: Float): Float = value * metrics.density
    fun px(value: Float): Int = (value * metrics.density).roundToInt()
    private fun sp(value: Float): Float = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, value, metrics)

    /** A centred text. */
    fun text(role: Role, color: Int, text: CharSequence = ""): TextView = TextView(context).apply {
        this.text = text
        gravity = Gravity.CENTER
        includeFontPadding = false
        breakStrategy = Layout.BREAK_STRATEGY_BALANCED
        hyphenationFrequency = Layout.HYPHENATION_FREQUENCY_NONE
        // A sentence may begin with a name in other letters. The language of the app decides, not the first letter.
        textDirection = if (arabic) View.TEXT_DIRECTION_ANY_RTL else View.TEXT_DIRECTION_LTR
        setTextColor(color)
        dress(this, role)
    }

    /** Gives a text its role; [scale] makes it smaller where there is little room. */
    fun dress(view: TextView, role: Role, scale: Float = 1f) {
        view.typeface = font(role.weight)
        // Digits that change must not make their neighbours jump.
        view.fontFeatureSettings = if (role == Role.Clock || role == Role.Time) "tnum" else null
        view.setTextSize(TypedValue.COMPLEX_UNIT_PX, sp(role.size * scale))
        view.letterSpacing = if (arabic) 0f else role.tracking / role.size
        TextViewCompat.setLineHeight(view, (sp(role.line * scale) + if (arabic) dp(4f) else 0f).roundToInt())
    }

    /** Words are never broken: when the longest one is wider than [width], all letters get smaller until it fits. */
    fun fitWords(view: TextView, width: Int) {
        // Android does not end a line after a hyphen. It would rather break "Maximilian-Alexander" in the middle.
        val open = view.text.replace(HYPHEN, "-\u200B")
        if (!view.text.contentEquals(open)) view.text = open
        val room = width - view.compoundPaddingLeft - view.compoundPaddingRight
        val widest = widestWord(open, view.paint)
        if (room <= 0 || widest <= room) return
        val share = 0.98f * room / widest
        val line = view.lineHeight * share
        view.setTextSize(TypedValue.COMPLEX_UNIT_PX, view.textSize * share)
        TextViewCompat.setLineHeight(view, line.roundToInt())
    }

    private fun widestWord(text: CharSequence, paint: TextPaint): Float {
        val places = BreakIterator.getLineInstance(locale).apply { setText(text.toString()) }
        var widest = 0f
        var start = places.first()
        var next = places.next()
        while (next != BreakIterator.DONE) {
            var end = next
            while (end > start && text[end - 1].isWhitespace()) end--
            widest = maxOf(widest, Layout.getDesiredWidth(text, start, end, paint))
            start = next
            next = places.next()
        }
        return widest
    }

    /** Shows that a keyboard or a switch has chosen something round. Android itself would draw a square over it. */
    fun chosen(canvas: Canvas, x: Float, y: Float, radius: Float) {
        val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = dp(3f); color = colors.ink }
        canvas.drawCircle(x, y, radius, ring)
    }

    /** For a text that is part of a drawing and does not grow with the text size of the phone. */
    fun paint(weight: Int, size: Float, color: Int): TextPaint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = font(weight)
        textSize = size
        textAlign = Paint.Align.CENTER
        textLocale = locale
        fontFeatureSettings = "tnum"
        this.color = color
    }

    /** Figtree, and IBM Plex Sans Arabic for Arabic letters wherever they turn up. */
    private fun font(weight: Int): Typeface = fonts.getOrPut(weight) {
        val latin = when (weight) { 700 -> CoreR.font.fb_figtree_bold; 600 -> CoreR.font.fb_figtree_semibold; else -> CoreR.font.fb_figtree_medium }
        val plex = when (weight) { 700 -> CoreR.font.fb_plex_arabic_bold; 600 -> CoreR.font.fb_plex_arabic_semibold; else -> CoreR.font.fb_plex_arabic_medium }
        if (Build.VERSION.SDK_INT >= 29) {
            fun family(id: Int) = FontFamily.Builder(Font.Builder(context.resources, id).setWeight(weight).build()).build()
            Typeface.CustomFallbackBuilder(family(latin)).addCustomFallback(family(plex)).setSystemFallback("sans-serif").build()
        } else {
            context.resources.getFont(if (arabic) plex else latin)
        }
    }

    private companion object {
        /** Between two parts of a name or a word. */
        val HYPHEN = Regex("(?<=\\p{L})-(?=\\p{L})")
    }
}

/** Where a line of this paint has to stand so that capitals and digits are in the middle of [centre]. */
internal fun TextPaint.baseline(centre: Float): Float {
    val bounds = android.graphics.Rect()
    getTextBounds("H", 0, 1, bounds)
    return centre - bounds.exactCenterY()
}
