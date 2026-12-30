package online.fambrella.alert.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.drawable.Drawable
import android.view.View
import androidx.annotation.DrawableRes
import online.fambrella.core.Face

/** A person: the photo, or the first letter on the person's own soft colour. Can have a ring and a small sign. */
internal class FaceView(context: Context, private val look: Look) : View(context) {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val picture = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val round = Path()
    private val area = RectF()
    private var sign: Drawable? = null
    private var signColor = 0

    /** Diameter without the ring. */
    var size = 0f
        set(value) {
            if (field != value) {
                field = value
                requestLayout()
            }
        }
    var ringWidth = 0f
    var ringColor = 0

    /** Behind the small sign, so that it stands free. */
    var ground = 0

    /** How strongly the face itself is drawn; the sign always stays clear. */
    var strength = 1f
        set(value) {
            field = value
            invalidate()
        }

    var face: Face? = null
        set(value) {
            if (field != value) {
                field = value
                photo = null
                contentDescription = value?.name
                invalidate()
            }
        }

    /** Takes the place of the letter once it is there. */
    var photo: Bitmap? = null
        set(value) {
            field = value
            invalidate()
        }

    val signed: Boolean get() = sign != null

    init {
        defaultFocusHighlightEnabled = false
    }

    fun sign(@DrawableRes icon: Int?, color: Int = 0, on: Int = 0) {
        sign = icon?.let { context.getDrawable(it)?.mutate()?.apply { setTint(on) } }
        signColor = color
        invalidate()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val side = kotlin.math.ceil(size + 2 * ringWidth).toInt()
        setMeasuredDimension(side, side)
    }

    override fun onDraw(canvas: Canvas) {
        val face = face ?: return
        val x = width / 2f
        val y = height / 2f
        val r = size / 2
        val layer = if (strength < 1f) canvas.saveLayerAlpha(0f, 0f, width.toFloat(), height.toFloat(), (255 * strength).toInt()) else canvas.save()
        val photo = photo
        if (photo != null) {
            area.set(x - r, y - r, x + r, y + r)
            round.rewind()
            round.addCircle(x, y, r, Path.Direction.CW)
            canvas.save()
            canvas.clipPath(round)
            canvas.drawBitmap(photo, null, area, picture)
            canvas.restore()
        } else {
            canvas.drawCircle(x, y, r, fill.apply { color = Palette.tint(face.colorIndex) })
            val letter = look.paint(600, size * 0.42f, Palette.INK)
            canvas.drawText(initial(face.name), x, letter.baseline(y), letter)
        }
        canvas.restoreToCount(layer)
        if (ringWidth > 0) {
            // It covers the edge of the photo by a pixel, so that nothing shines through between them.
            val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = ringWidth + 1; color = ringColor }
            canvas.drawCircle(x, y, r + (ringWidth - 1) / 2, ring)
        }
        if (isFocused) look.chosen(canvas, x, y, r - look.dp(1.5f))
        sign?.let { drawSign(canvas, it, x, y, r) }
    }

    private fun drawSign(canvas: Canvas, icon: Drawable, x: Float, y: Float, r: Float) {
        // On a small screen the faces shrink, and the sign must not hide the letter.
        val unit = minOf(look.dp(1f), size / 40)
        val outer = 11 * unit
        val side = if (layoutDirection == LAYOUT_DIRECTION_RTL) -1 else 1
        val sx = x + side * (r - outer + 5 * unit)
        val sy = y + r - outer + 5 * unit
        canvas.drawCircle(sx, sy, outer, fill.apply { color = ground })
        canvas.drawCircle(sx, sy, outer - 2 * unit, fill.apply { color = signColor })
        val half = 6.5f * unit
        icon.setBounds((sx - half).toInt(), (sy - half).toInt(), (sx + half).toInt(), (sy + half).toInt())
        icon.draw(canvas)
    }

    private fun initial(name: String): String {
        val clean = name.trim()
        if (clean.isEmpty()) return ""
        return clean.substring(0, clean.offsetByCodePoints(0, 1)).uppercase(look.locale)
    }
}
