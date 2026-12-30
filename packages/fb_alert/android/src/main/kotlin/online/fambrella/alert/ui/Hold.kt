package online.fambrella.alert.ui

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.os.SystemClock
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat.AccessibilityActionCompat

/**
 * A press that has to last, for what nobody may do by accident. The phone ticks faster and faster meanwhile. It is timed
 * by the clock and not by an animation, because a person may have switched those off.
 */
internal class Hold(private val view: View, private val early: () -> Unit, private val held: () -> Unit) {
    var lengthMs = 2000L
    private var since = 0L
    private var x = 0f
    private var y = 0f
    private val ticks = TICKS.map { share -> share to Runnable { feel(HapticFeedbackConstants.CLOCK_TICK) } }
    private val end = Runnable {
        feel(HapticFeedbackConstants.LONG_PRESS)
        since = 0
        view.invalidate()
        held()
    }

    /** How much of the time is over, from 0 to 1. */
    val share: Float
        get() = if (since == 0L) 0f else ((SystemClock.uptimeMillis() - since).toFloat() / lengthMs).coerceIn(0f, 1f)

    fun onTouch(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> press(event)
            // The finger may move a little.
            MotionEvent.ACTION_MOVE -> if (maxOf(kotlin.math.abs(event.x - x), kotlin.math.abs(event.y - y)) > maxOf(view.width, view.height)) release()
            MotionEvent.ACTION_CANCEL -> release()
            MotionEvent.ACTION_UP -> if (release()) early()
        }
        return true
    }

    private fun press(event: MotionEvent) {
        release()
        since = SystemClock.uptimeMillis()
        x = event.x
        y = event.y
        view.parent?.requestDisallowInterceptTouchEvent(true)
        view.isPressed = true
        feel(HapticFeedbackConstants.VIRTUAL_KEY)
        ticks.forEach { (share, tick) -> view.postDelayed(tick, (lengthMs * share).toLong()) }
        view.postDelayed(end, lengthMs)
        view.invalidate()
    }

    /** Lets go. True when it was too early. */
    fun release(): Boolean {
        val pressed = since != 0L
        since = 0
        view.isPressed = false
        ticks.forEach { (_, tick) -> view.removeCallbacks(tick) }
        view.removeCallbacks(end)
        view.invalidate()
        return pressed
    }

    private fun feel(constant: Int) {
        view.performHapticFeedback(constant)
    }

    private companion object {
        val TICKS = listOf(0.25f, 0.45f, 0.6f, 0.72f, 0.82f, 0.9f, 0.96f)
    }
}

/**
 * A wide button that has to be held and fills from the side where reading begins. After a short tap it says [hint] for a
 * moment. A screen reader does it with a double tap that lasts.
 */
@SuppressLint("ViewConstructor", "ClickableViewAccessibility")
internal class HoldButton(context: Context, look: Look, style: Style, private val word: String, private val hint: String, does: () -> Unit) :
    WideButton(context, look, style, slim = true) {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = look.colors.safe.alpha(0.2f) }
    private val shape = Path()
    private val hold = Hold(this, ::explain, does)
    private val back = Runnable { text = word }

    init {
        text = word
        ViewCompat.setAccessibilityLiveRegion(this, ViewCompat.ACCESSIBILITY_LIVE_REGION_POLITE)
        ViewCompat.replaceAccessibilityAction(this, AccessibilityActionCompat.ACTION_LONG_CLICK, word) { _, _ -> does(); true }
        setOnClickListener { explain() }
    }

    private fun explain() {
        text = hint
        removeCallbacks(back)
        postDelayed(back, 3000)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean = hold.onTouch(event)

    override fun onDraw(canvas: Canvas) {
        val share = hold.share
        if (share > 0) {
            shape.rewind()
            shape.addRoundRect(0f, 0f, width.toFloat(), height.toFloat(), corner, corner, Path.Direction.CW)
            canvas.save()
            canvas.clipPath(shape)
            val reach = width * share
            if (layoutDirection == LAYOUT_DIRECTION_RTL) canvas.drawRect(width - reach, 0f, width.toFloat(), height.toFloat(), fill)
            else canvas.drawRect(0f, 0f, reach, height.toFloat(), fill)
            canvas.restore()
            postInvalidateOnAnimation()
        }
        super.onDraw(canvas)
    }

    override fun onDetachedFromWindow() {
        hold.release()
        removeCallbacks(back)
        super.onDetachedFromWindow()
    }
}
