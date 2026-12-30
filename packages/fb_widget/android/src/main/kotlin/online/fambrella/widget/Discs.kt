package online.fambrella.widget

import android.graphics.Canvas
import android.graphics.Paint
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/** The round button that a small widget is, with a stack of signs and words in its middle. */
internal class Disc(width: Int, height: Int, private val type: Type) {
    /** As large as its place allows, but it stays a button. */
    val size: Int = min(min(width, height).toFloat(), type.dp(LARGEST)).toInt()
    private val radius = size / 2f

    /** How large it is compared to a widget of two by two cells. */
    private val share = size / type.dp(LARGEST)

    fun sos(canvas: Canvas, scene: SosScene, palette: Palette) {
        ground(canvas, palette.sos, palette.sos)
        when (scene) {
            is SosScene.Ready -> type.centred(canvas, scene.text, 700, size * 0.263f, radius, radius, palette.onSos)
            is SosScene.Running -> stack(canvas, sequence {
                for (part in PARTS) for (lines in 1..2) yield(listOfNotNull(words(scene.text, 600, 22f * part, palette.onSos, lines)))
            })
            is SosScene.Call -> stack(canvas, sequenceOf(listOf(
                icon(R.drawable.fb_widget_ic_call, size * 0.25f, palette.onSos),
                Piece(type.paint(700, size * 0.24f, 0).measureText(scene.number), size * 0.26f) { to, left, top ->
                    type.centred(to, scene.number, 700, size * 0.24f, left + type.paint(700, size * 0.24f, 0).measureText(scene.number) / 2, top + size * 0.13f, palette.onSos)
                },
            )))
        }
    }

    fun ok(canvas: Canvas, scene: OkScene, palette: Palette) {
        val question = scene.question
        val (ground, ink) = when {
            question != null -> palette.sun to palette.onSun
            scene.face.mood == OkFace.Mood.Done -> palette.safe to palette.onSafe
            else -> palette.calm to if (scene.face.mood == OkFace.Mood.Busy) palette.inkSoft else palette.ink
        }
        ground(canvas, ground, if (ground == palette.calm) palette.edge else ground)
        val sign = if (scene.signedIn) scene.face.mood.icon else R.drawable.fb_widget_ic_account
        stack(canvas, sequence {
            if (question != null) for (part in PARTS) for (lines in 1..2) {
                val answer = words(scene.face.text, 600, 19f * part, ink, 1) ?: continue
                words(question.asks, 500, 15f * part, ink, lines)?.let { yield(listOf(it, answer)) }
            }
            for (part in PARTS) for (lines in 1..2) words(scene.face.text, 600, 19f * part, ink, lines)?.let { yield(listOf(icon(sign, max(type.dp(18f), type.dp(40f) * share * part), ink), it)) }
            // The words say more than the sign. Only where no word has room does the sign stand alone.
            for (part in PARTS) for (lines in 1..3) words(scene.face.text, 600, 19f * part, ink, lines)?.let { yield(listOf(it)) }
            yield(listOf(icon(sign, size * 0.42f, ink)))
        })
    }

    private fun ground(canvas: Canvas, color: Int, edge: Int) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        canvas.drawCircle(radius, radius, radius, paint.apply { this.color = color })
        if (edge != color) canvas.drawCircle(radius, radius, radius - type.dp(0.5f), paint.apply {
            this.color = edge
            style = Paint.Style.STROKE
            strokeWidth = type.dp(1f)
        })
    }

    /** Something with a size that can be drawn anywhere. */
    private class Piece(val width: Float, val height: Float, val draw: (Canvas, Float, Float) -> Unit)

    private fun icon(id: Int, size: Float, color: Int) = Piece(size, size) { to, left, top -> type.icon(to, id, left, top, size, color) }

    /** Null when a word would have to be broken. [largest] is the size in the largest button; nothing gets smaller than 13. */
    private fun words(text: String, weight: Int, largest: Float, color: Int, lines: Int): Piece? {
        val px = type.sp(max(13f, largest * share))
        // Several lines stand higher and lower in the circle, where it is narrower.
        val block = TextBlock(text, type.paint(weight, px, color, text), px * 4 / 3, size * if (lines == 1) 0.9f else 0.78f, lines)
        return if (!block.whole) null else Piece(block.width, block.height) { to, left, top -> block.draw(to, left - (block.room - block.width) / 2, top) }
    }

    /** Draws the first of the [options] that has room in the circle, or the last one. */
    private fun stack(canvas: Canvas, options: Sequence<List<Piece>>) {
        val gap = type.dp(4f) * share
        fun height(pieces: List<Piece>) = pieces.fold(0f) { sum, it -> sum + it.height } + gap * (pieces.size - 1)
        fun inside(pieces: List<Piece>): Boolean {
            var top = -height(pieces) / 2
            return pieces.isNotEmpty() && pieces.all { piece ->
                // The outermost fifth of a line holds no more than parts of letters.
                val far = max(abs(top + piece.height * 0.2f), abs(top + piece.height * 0.8f))
                top += piece.height + gap
                hypot(piece.width / 2, far) <= radius - type.dp(7f)
            }
        }
        val pieces = options.firstOrNull(::inside) ?: options.last()
        var top = radius - height(pieces) / 2
        for (piece in pieces) {
            piece.draw(canvas, radius - piece.width / 2, top)
            top += piece.height + gap
        }
    }

    private companion object {
        const val LARGEST = 152f
        val PARTS = listOf(1f, 0.9f, 0.8f, 0.7f, 0.6f)
    }
}
