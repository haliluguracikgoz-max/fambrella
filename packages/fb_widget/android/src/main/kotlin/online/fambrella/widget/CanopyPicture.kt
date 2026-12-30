package online.fambrella.widget

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF

/** Draws the umbrella with the faces and the words in it. Everything that can be tapped lies above it, unseen. */
internal class CanopyPicture(private val plan: Canopy, private val type: Type) {
    fun draw(canvas: Canvas, palette: Palette, faces: (Person) -> Bitmap) {
        plan.umbrella.draw(canvas, palette, plan.drop, { plan.seamEnds[it] }) { row, column ->
            if (column == plan.lit) Person.Panel.Lit else plan.places.firstOrNull { it.row == row && it.column == column }?.person?.panel ?: Person.Panel.Calm
        }
        for (place in plan.places) if (place.person == null) ring(canvas, place, palette) else person(canvas, place, place.person, faces(place.person), palette)
        for (caption in plan.captions) {
            Canopy.caption(caption.first, caption.second, caption.room, plan.under, type, plan.grow) { ink(it, caption.person.panel, palette) }.draw(canvas, caption.middle, caption.top)
        }
        plan.across?.let { spot ->
            Canopy.sentence(spot.across, spot.room, spot.lines, type, plan.grow) { ink(it, Person.Panel.Calm, palette) }.draw(canvas, spot.middle, spot.top)
        }
    }

    private fun person(canvas: Canvas, place: Place, person: Person, face: Bitmap, palette: Palette) {
        // The face and its sign are put together first, because the sign cuts a gap into the face.
        val left = place.middle - plan.face / 2
        val saved = canvas.saveLayer(RectF(left - plan.face / 2, place.top - plan.face / 2, left + plan.face * 1.5f, place.top + plan.face * 1.5f), null)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { alpha = if (person.dim) DIM else 255 }
        canvas.drawBitmap(face, null, RectF(left, place.top, left + plan.face, place.top + plan.face), paint)
        person.sign?.let { sign(canvas, it, person.panel, left, place.top, palette) }
        canvas.restoreToCount(saved)
        if (plan.under.names) {
            val name = Canopy.name(person.name, plan.width / plan.columns.toFloat(), plan.nameRole, type, plan.grow, ink(Line.Tone.Strong, person.panel, palette))
            name.draw(canvas, place.nameMiddle - name.room / 2f, place.nameTop)
        }
    }

    /** The place of everybody who found none of their own. */
    private fun ring(canvas: Canvas, place: Place, palette: Palette) {
        val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = type.dp(1.5f)
            color = palette.onCanopy.alpha(0.36f)
        }
        val radius = plan.face / 2
        canvas.drawCircle(place.middle, place.top + radius, radius - ring.strokeWidth / 2, ring)
        type.centred(canvas, "+${plan.more}", 600, plan.face * 0.36f, place.middle, place.top + radius, palette.onCanopy)
    }

    private fun ink(tone: Line.Tone, panel: Person.Panel, palette: Palette): Int = when (panel) {
        Person.Panel.Calm -> when (tone) {
            Line.Tone.Strong, Line.Tone.Alarm -> palette.onCanopy
            Line.Tone.Soft -> palette.onCanopy.alpha(0.72f)
            Line.Tone.Warn -> AMBER
        }
        Person.Panel.Lit -> palette.onSun
        Person.Panel.Alarm -> palette.onSos
    }

    /** The small sign at the lower end of a face, with a gap cut out of the face around it. */
    private fun sign(canvas: Canvas, sign: Person.Sign, panel: Person.Panel, faceLeft: Float, faceTop: Float, palette: Palette) {
        val size = (plan.face * 0.42f).coerceIn(type.dp(15f), type.dp(28f))
        // Beside a small face rather than on it, so that the initial can be read.
        val out = size * (if (plan.face < type.dp(40f)) 0.34f else 0.22f) - size / 2
        val x = if (type.rtl) faceLeft - out else faceLeft + plan.face + out
        val y = faceTop + plan.face + size * 0.12f - size / 2
        canvas.drawCircle(x, y, size / 2 + type.dp(2f), Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) })
        val (back, front) = when {
            sign == Person.Sign.Alarm -> palette.onSos to palette.sos
            sign == Person.Sign.LowBattery -> AMBER to INK
            panel == Person.Panel.Lit -> palette.canopy to palette.onCanopy
            else -> palette.canopy.over(palette.onCanopy, 0.24f) to palette.onCanopy
        }
        canvas.drawCircle(x, y, size / 2, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = back })
        val icon = when (sign) {
            Person.Sign.LowBattery -> R.drawable.fb_widget_ic_battery_low
            Person.Sign.NoSignal -> R.drawable.fb_widget_ic_no_signal
            Person.Sign.Off -> R.drawable.fb_widget_ic_off
            Person.Sign.Hidden -> R.drawable.fb_widget_ic_hidden
            Person.Sign.Paused -> R.drawable.fb_widget_ic_paused
            Person.Sign.Alarm -> R.drawable.fb_widget_ic_alarm
        }
        type.icon(canvas, icon, x - size * 0.34f, y - size * 0.34f, size * 0.68f, front)
    }

    private companion object {
        /** How much of a face is left when its phone cannot be reached, of 255. */
        const val DIM = 115

        /** The warning colour on the umbrella, which is dark in both themes. */
        const val AMBER = 0xFFFFB964.toInt()
        const val INK = 0xFF141E33.toInt()
    }
}
