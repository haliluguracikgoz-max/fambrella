package online.fambrella.alert.ui

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.icu.text.MeasureFormat
import android.icu.util.Measure
import android.icu.util.MeasureUnit
import android.os.SystemClock
import android.view.View
import android.widget.TextView
import androidx.core.view.ViewCompat
import java.util.Locale

/** Seconds that are left, rounded up: it says 1 until the time is really over. */
internal fun secondsLeft(endMs: Long, now: Long = SystemClock.elapsedRealtime()): Int = ((endMs - now + 999) / 1000).toInt().coerceAtLeast(0)

/** Spoken only now and then; a voice that counts every second would talk over everything else. */
internal fun isSpoken(seconds: Int): Boolean = seconds % 60 == 0 || seconds == 30 || seconds == 20 || seconds == 10

/** Calls [tick] now and at every change of the second, for as long as the view is on the screen. */
internal class Ticker(private val view: View, private val tick: () -> Unit) : View.OnAttachStateChangeListener {
    private val again = object : Runnable {
        override fun run() {
            tick()
            view.postDelayed(this, 200)
        }
    }

    init {
        view.addOnAttachStateChangeListener(this)
    }

    override fun onViewAttachedToWindow(v: View) = again.run()

    override fun onViewDetachedFromWindow(v: View) {
        view.removeCallbacks(again)
    }
}

/** The countdown after a crash: a ring that empties, and the seconds in it. */
internal class CountRing(context: Context, private val look: Look, color: Int) : View(context) {
    private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeWidth = look.dp(10f)
        this.color = color
    }
    private val rest = Paint(ring).apply { this.color = color.alpha(0.28f) }
    private val number = look.paint(600, look.dp(Role.Count.size), color).apply { letterSpacing = Role.Count.tracking / Role.Count.size }
    private val area = RectF()
    private var endMs = 0L
    private var lengthMs = 1L
    private var shown = -1

    /** Where there is little room. */
    var scale = 1f
        set(value) {
            if (field != value) {
                field = value
                requestLayout()
            }
        }

    init {
        ViewCompat.setAccessibilityLiveRegion(this, ViewCompat.ACCESSIBILITY_LIVE_REGION_ASSERTIVE)
        Ticker(this) {
            val seconds = secondsLeft(endMs)
            if (seconds != shown) {
                shown = seconds
                if (contentDescription == null || isSpoken(seconds)) contentDescription = look.spoken(seconds)
            }
            // Without motion the ring still says how much is left, only in steps.
            if (ValueAnimator.areAnimatorsEnabled()) postInvalidateOnAnimation() else invalidate()
        }
    }

    fun count(endMs: Long, lengthMs: Long) {
        this.endMs = endMs
        this.lengthMs = lengthMs.coerceAtLeast(1)
        invalidate()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val side = look.px(200f * scale)
        setMeasuredDimension(side, side)
    }

    override fun onDraw(canvas: Canvas) {
        val left = (endMs - SystemClock.elapsedRealtime()).coerceIn(0, lengthMs)
        val inset = ring.strokeWidth / 2
        area.set(inset, inset, width - inset, height - inset)
        canvas.drawOval(area, rest)
        if (left > 0) canvas.drawArc(area, -90f, 360f * left / lengthMs, false, ring)
        number.textSize = look.dp(Role.Count.size * scale)
        canvas.drawText(secondsLeft(endMs).toString(), width / 2f, number.baseline(height / 2f), number)
        if (left > 0 && ValueAnimator.areAnimatorsEnabled()) postInvalidateOnAnimation()
    }
}

/** Minutes and seconds that are left. */
internal fun Look.clock(color: Int, endMs: Long): TextView = text(Role.Clock, color).also { view ->
    ViewCompat.setAccessibilityLiveRegion(view, ViewCompat.ACCESSIBILITY_LIVE_REGION_POLITE)
    view.textDirection = View.TEXT_DIRECTION_LTR
    fun tick() {
        val seconds = secondsLeft(endMs)
        val text = minutes(seconds)
        if (view.text.toString() != text) {
            view.text = text
            if (view.contentDescription == null || isSpoken(seconds)) view.contentDescription = spoken(seconds)
        }
    }
    tick()
    Ticker(view, ::tick)
}

/** `1:42` */
internal fun minutes(seconds: Int): String = "%d:%02d".format(Locale.ROOT, seconds / 60, seconds % 60)

/** "1 minute, 42 seconds", for a screen reader. */
internal fun Look.spoken(seconds: Int): String {
    val parts = listOf(Measure(seconds / 60, MeasureUnit.MINUTE), Measure(seconds % 60, MeasureUnit.SECOND))
    val told = parts.filter { it.number.toInt() > 0 }.ifEmpty { parts.takeLast(1) }
    return MeasureFormat.getInstance(locale, MeasureFormat.FormatWidth.WIDE).formatMeasures(*told.toTypedArray())
}

/** The mark of the brand, for a question that nobody in particular asks. */
internal class MarkView(context: Context, private val look: Look, color: Int) : View(context) {
    private val mark = context.getDrawable(online.fambrella.alert.R.drawable.fb_alert_mark)?.mutate()?.apply { setTint(color) }

    var size = 0f
        set(value) {
            if (field != value) {
                field = value
                requestLayout()
            }
        }

    init {
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) = setMeasuredDimension(size.toInt(), size.toInt())

    override fun onDraw(canvas: Canvas) {
        mark?.setBounds(0, 0, width, height)
        mark?.draw(canvas)
    }
}
