package online.fambrella.alert.own

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.drawable.Drawable
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.view.animation.LinearInterpolator
import android.widget.Button
import androidx.annotation.DrawableRes
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat.AccessibilityActionCompat
import java.util.Locale
import kotlin.math.PI
import kotlin.math.sin
import online.fambrella.alert.R
import online.fambrella.alert.sos.trace
import online.fambrella.alert.ui.Hold
import online.fambrella.alert.ui.Look
import online.fambrella.alert.ui.Role
import online.fambrella.alert.ui.Ticker
import online.fambrella.alert.ui.alpha
import online.fambrella.alert.ui.baseline
import online.fambrella.alert.ui.isSpoken
import online.fambrella.alert.ui.spoken
import online.fambrella.alert.ui.words

/** The round thing in the middle: first the button, then the time since the SOS began. */
@SuppressLint("ViewConstructor", "ClickableViewAccessibility")
internal class DiscView(context: Context, private val look: Look) : View(context) {
    /** What the person does with it. */
    interface Listener {
        /** Held long enough. */
        fun onHeld()

        /** Let go too soon. */
        fun onEarly()

        /** Touched once by somebody who cannot hold it, or where a touch is enough. */
        fun onTap()
    }

    var listener: Listener? = null

    var disc: SosPage.Disc? = null
        set(value) {
            if (field == value) return
            field = value
            seconds = -1
            if (value is SosPage.Disc.Press) hold.lengthMs = value.lengthMs else hold.release()
            describe()
            breathe()
            invalidate()
        }

    /** Where there is little room. */
    var scale = 1f
        set(value) {
            if (field != value) {
                field = value
                requestLayout()
            }
        }

    /** The radius of the disc itself. */
    val radius: Float get() = look.dp(108f * scale)

    private val hold = Hold(this, { listener?.onEarly() }, { listener?.onHeld() })
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    private val area = RectF()
    private var seconds = -1
    private var breath = 0f
    private val breathing = ValueAnimator.ofFloat(0f, (2 * PI).toFloat()).apply {
        duration = 2600
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener { breath = sin(it.animatedValue as Float); invalidate() }
    }

    init {
        defaultFocusHighlightEnabled = false
        setOnClickListener { listener?.onTap() }
        Ticker(this) {
            val disc = disc as? SosPage.Disc.Runs ?: return@Ticker
            val now = since(disc)
            if (now == seconds) return@Ticker
            val spoken = seconds < 0 || isSpoken(now)
            seconds = now
            if (spoken) describe()
            invalidate()
        }
    }

    private fun since(disc: SosPage.Disc.Runs): Int = ((SystemClock.elapsedRealtime() - disc.sinceMs) / 1000).toInt().coerceAtLeast(0)

    private fun describe() {
        val res = look.context.resources
        val disc = disc
        contentDescription = when (disc) {
            is SosPage.Disc.Press -> res.getString(R.string.fb_alert_sos_word)
            is SosPage.Disc.Runs -> "${res.getString(R.string.fb_alert_sos_on)}, ${look.spoken(since(disc))}"
            is SosPage.Disc.Number -> res.words(R.string.fb_alert_emergency_call, disc.number)
            SosPage.Disc.Done, null -> null
        }
        isClickable = disc is SosPage.Disc.Press || disc is SosPage.Disc.Number
        isFocusable = isClickable
        importantForAccessibility = if (disc == SosPage.Disc.Done) IMPORTANT_FOR_ACCESSIBILITY_NO else IMPORTANT_FOR_ACCESSIBILITY_YES
        if (disc is SosPage.Disc.Press) {
            // A screen reader holds with a double tap that lasts; a short one asks first.
            ViewCompat.replaceAccessibilityAction(this, AccessibilityActionCompat.ACTION_LONG_CLICK, res.getString(R.string.fb_alert_sos_start)) { _, _ ->
                listener?.onHeld()
                true
            }
        } else {
            ViewCompat.removeAccessibilityAction(this, AccessibilityNodeInfo.ACTION_LONG_CLICK)
        }
    }

    override fun getAccessibilityClassName(): CharSequence = if (isClickable) Button::class.java.name else super.getAccessibilityClassName()

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (disc !is SosPage.Disc.Press) return super.onTouchEvent(event)
        if (event.actionMasked == MotionEvent.ACTION_DOWN) trace("finger down")
        return hold.onTouch(event)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        // With room for the ring that closes outside of it.
        val side = look.px((216f + 2 * RING) * scale)
        setMeasuredDimension(side, side)
    }

    override fun onDraw(canvas: Canvas) {
        val c = look.colors
        val x = width / 2f
        val y = height / 2f
        when (val disc = disc) {
            is SosPage.Disc.Press -> {
                canvas.drawCircle(x, y, radius * (if (hold.share > 0) 0.97f else 1f), fill.apply { color = c.sos })
                word(canvas, look.context.getString(R.string.fb_alert_sos_word), x, y, c.onSos)
                closing(canvas, x, y)
            }
            is SosPage.Disc.Runs -> running(canvas, disc, x, y)
            is SosPage.Disc.Number -> {
                canvas.drawCircle(x, y, radius, fill.apply { color = c.sos })
                icon(canvas, R.drawable.fb_alert_phone, x, y - look.dp(40f * scale), look.dp(44f * scale), c.onSos)
                word(canvas, disc.number, x, y + look.dp(28f * scale), c.onSos)
            }
            SosPage.Disc.Done -> {
                canvas.drawCircle(x, y, radius, fill.apply { color = c.card })
                canvas.drawCircle(x, y, radius - look.dp(1f), ring.apply { color = c.line; strokeWidth = look.dp(2f) })
                icon(canvas, R.drawable.fb_alert_check, x, y, look.dp(88f * scale), c.safe)
            }
            null -> Unit
        }
        if (isFocused) look.chosen(canvas, x, y, radius + look.dp(6f * scale))
    }

    /** Clockwise in every language, like a clock. */
    private fun closing(canvas: Canvas, x: Float, y: Float) {
        val share = hold.share
        if (share == 0f) return
        ring.strokeWidth = look.dp(4f)
        val r = radius + look.dp(10f * scale) + ring.strokeWidth / 2
        canvas.drawCircle(x, y, r, ring.apply { color = look.colors.sos.alpha(0.2f) })
        area.set(x - r, y - r, x + r, y + r)
        canvas.drawArc(area, -90f, 360 * share, false, ring.apply { color = look.colors.sos })
        postInvalidateOnAnimation()
    }

    private fun running(canvas: Canvas, disc: SosPage.Disc.Runs, x: Float, y: Float) {
        val c = look.colors
        canvas.drawCircle(x, y, radius, fill.apply { color = c.sosSoft })
        ring.strokeWidth = look.dp(4f + breath)
        canvas.drawCircle(x, y, radius - ring.strokeWidth / 2, ring.apply { color = c.sos })
        val now = since(disc)
        val time = if (now < 3600) "%d:%02d".format(Locale.ROOT, now / 60, now % 60)
        else "%d:%02d:%02d".format(Locale.ROOT, now / 3600, now / 60 % 60, now % 60)
        val hero = look.paint(600, look.dp(64f * scale), c.sosText).apply { letterSpacing = Role.Time.tracking / Role.Time.size }
        // Two lines as one block: 68 for the time, 2 between them, 20 for the word.
        canvas.drawText(time, x, hero.shrunk(time).baseline(y - look.dp(11f * scale)), hero)
        val label = look.context.getString(R.string.fb_alert_sos_on)
        val small = look.paint(600, look.dp(15f * scale), c.sosText)
        canvas.drawText(label, x, small.shrunk(label).baseline(y + look.dp(35f * scale)), small)
    }

    private fun word(canvas: Canvas, text: String, x: Float, y: Float, color: Int) {
        val paint = look.paint(700, look.dp(64f * scale), color).apply { letterSpacing = -0.5f / 64 }
        canvas.drawText(text, x, paint.shrunk(text).baseline(y), paint)
    }

    /** Smaller when it would touch the edge. */
    private fun android.text.TextPaint.shrunk(text: String) = apply {
        val room = radius * 1.65f
        val wide = measureText(text)
        if (wide > room) textSize *= room / wide
    }

    private fun icon(canvas: Canvas, @DrawableRes id: Int, x: Float, y: Float, size: Float, color: Int) {
        val icon: Drawable = context.getDrawable(id)?.mutate() ?: return
        icon.setTint(color)
        icon.setBounds((x - size / 2).toInt(), (y - size / 2).toInt(), (x + size / 2).toInt(), (y + size / 2).toInt())
        icon.draw(canvas)
    }

    private fun breathe() {
        // Slower than once in two seconds, and still where the person does not want motion.
        if (disc is SosPage.Disc.Runs && isAttachedToWindow && ValueAnimator.areAnimatorsEnabled()) breathing.start()
        else {
            breathing.cancel()
            breath = 0f
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        breathe()
    }

    override fun onDetachedFromWindow() {
        hold.release()
        breathing.cancel()
        super.onDetachedFromWindow()
    }

    private companion object {
        /** Between the disc and the outer edge of the ring. */
        const val RING = 14f
    }
}
