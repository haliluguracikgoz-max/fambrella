package online.fambrella.alert.ui

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.RippleDrawable
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextDirectionHeuristics
import android.text.style.ReplacementSpan
import android.view.Gravity
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Button
import android.widget.TextView
import online.fambrella.alert.R

/** A wide button as the emergency screens use it. The cards take the tall one, the pages the [slim] one. */
internal open class WideButton(context: Context, protected val look: Look, private val style: Style, private val slim: Boolean = false) :
    TextView(context) {
    enum class Style { Filled, Outline, Red, Quiet }

    /** How round its corners are. */
    protected val corner = look.dp(if (slim) 16f else 20f)

    init {
        val c = look.colors
        val (fill, text) = when (style) {
            Style.Filled -> c.action to c.onAction
            Style.Outline -> c.card to c.ink
            Style.Red -> c.sos to c.onSos
            Style.Quiet -> 0 to c.ink
        }
        val shape = GradientDrawable().apply {
            cornerRadius = corner
            setColor(fill)
            if (style == Style.Outline) setStroke(look.px(1f), c.line)
        }
        val mask = GradientDrawable().apply { cornerRadius = corner; setColor(-1) }
        background = RippleDrawable(ColorStateList.valueOf(text.alpha(0.16f)), shape, mask)
        gravity = Gravity.CENTER
        includeFontPadding = false
        isClickable = true
        isFocusable = true
        setTextColor(text)
        val side = look.px(20f)
        val edge = look.px(if (style == Style.Quiet || slim) 8f else 14f)
        setPadding(side, edge, side, edge)
        fit(if (slim) 56f else 72f)
    }

    /** Smaller where there is little room, but never too small for a thumb. */
    fun fit(height: Float) {
        look.dress(this, if (style == Style.Quiet || slim) Role.Label else Role.Heading)
        minHeight = look.px(if (style == Style.Quiet) 56f else height)
    }

    /** A telephone before the word. */
    fun phone() {
        val icon = context.getDrawable(R.drawable.fb_alert_phone)?.mutate() ?: return
        icon.setTint(currentTextColor)
        // Icon and word are centred together, so the icon is part of the text.
        val size = look.px(24f)
        icon.setBounds(0, 0, size, size)
        val gap = look.px(8f)
        text = SpannableStringBuilder("\u00A0").append(text).apply {
            setSpan(IconSpan(icon, gap), 0, 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
    }

    override fun getAccessibilityClassName(): CharSequence = Button::class.java.name

    override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(info)
        info.text = text.toString().trim('\u00A0')
    }
}

/**
 * The way to the person's own SOS on the card of somebody else: a ring in the colour of the letters, as on the page of a
 * timer. Red would say that this is the SOS that rings.
 */
internal class SosRing(context: Context, private val look: Look, ink: Int) : View(context) {
    private val word = context.getString(R.string.fb_alert_sos_word)
    private val letters = look.paint(600, look.sp(15f), ink)

    init {
        fun disc() = GradientDrawable().apply { shape = GradientDrawable.OVAL }
        val ring = disc().apply { setStroke(look.px(1.5f), ink.alpha(0.4f)) }
        background = RippleDrawable(ColorStateList.valueOf(ink.alpha(0.16f)), ring, disc().apply { setColor(-1) })
        contentDescription = context.getString(R.string.fb_alert_sos_own)
        isClickable = true
        isFocusable = true
    }

    /** Large enough for a thumb, and larger when the letters are. */
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) =
        maxOf(look.px(48f), (letters.measureText(word) + look.dp(18f)).toInt()).let { setMeasuredDimension(it, it) }

    override fun onDraw(canvas: Canvas) = canvas.drawText(word, width / 2f, letters.baseline(height / 2f), letters)

    override fun getAccessibilityClassName(): CharSequence = Button::class.java.name
}

/** Behind something small that can be touched. The finger has a little more room than the eye sees. */
internal fun Look.pill(radius: Float): Drawable {
    val c = colors
    fun shape(color: Int) = GradientDrawable().apply { cornerRadius = dp(radius); setColor(color) }
    val card = shape(c.card).apply { setStroke(px(1f), c.line) }
    return InsetDrawable(RippleDrawable(ColorStateList.valueOf(c.ink.alpha(0.16f)), card, shape(-1)), 0, px(4f), 0, px(4f))
}

/** An icon in a line of text, in the middle of the capitals. */
private class IconSpan(private val icon: Drawable, private val gap: Int) : ReplacementSpan() {
    override fun getSize(paint: Paint, text: CharSequence?, start: Int, end: Int, fm: Paint.FontMetricsInt?): Int =
        icon.bounds.width() + gap

    override fun draw(canvas: Canvas, text: CharSequence?, start: Int, end: Int, x: Float, top: Int, y: Int, bottom: Int, paint: Paint) {
        val capitals = Rect().also { paint.getTextBounds("H", 0, 1, it) }
        val rtl = text is Spanned && TextDirectionHeuristics.FIRSTSTRONG_LTR.isRtl(text, 0, text.length)
        canvas.save()
        canvas.translate(x + if (rtl) gap else 0, y + capitals.exactCenterY() - icon.bounds.height() / 2f)
        icon.draw(canvas)
        canvas.restore()
    }
}
