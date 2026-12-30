package online.fambrella.widget

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import kotlin.math.asin
import kotlin.math.min

/**
 * The umbrella over the family, as on the home screen of the app: one panel per person, the seams lean towards the
 * middle, and every panel ends in an arch with its tips down. A large family has several rows, one edge below the
 * other. All measures are pixels.
 */
internal class Umbrella(
    private val width: Float,
    private val columns: Int,
    /** Where the tips of each row are. */
    private val edges: List<Float>,
    private val depth: Float,
    private val corner: Float,
    private val rtl: Boolean,
    private val density: Float,
) {
    private val soft = SOFT * density
    private val edge = edges.last()

    /** Where the seam [column] is at the height [y], counted from the start side. Between two seams is the middle of a panel. */
    fun at(column: Float, y: Float): Float {
        val share = column / columns
        val x = soft + (if (rtl) 1 - share else share) * (width - 2 * soft)
        val up = ((edge - y) / (edge + 24 * density)).coerceAtLeast(0f)
        return width / 2 + (x - width / 2) * (1 - LEAN * up * up)
    }

    /**
     * Draws all panels. Those that [look] gives a colour hang down by [drop]. The seams part the faces and end at
     * [seamEnd], above the words, so that no word in any language runs into one.
     */
    fun draw(canvas: Canvas, palette: Palette, drop: Float, seamEnd: (row: Int) -> Float, look: (row: Int, column: Int) -> Person.Panel) {
        solid(canvas, silhouette(), palette.canopy)
        val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = density
            color = palette.onCanopy.alpha(0.16f)
        }
        // From the lowest row up, because a panel with a colour hangs over the row below it.
        for (row in edges.indices.reversed()) {
            for (column in 0 until columns) when (look(row, column)) {
                Person.Panel.Calm -> if (row < edges.lastIndex) canvas.drawPath(Path().apply {
                    moveTo(left(column, edges[row]), edges[row])
                    arch(left(column, edges[row]), right(column, edges[row]), edges[row])
                }, line)
                Person.Panel.Lit -> solid(canvas, panel(row, column, drop), palette.sun)
                Person.Panel.Alarm -> solid(canvas, panel(row, column, drop), palette.sos)
            }
            for (column in 1 until columns) if (look(row, column - 1) == Person.Panel.Calm && look(row, column) == Person.Panel.Calm) {
                canvas.drawPath(Path().apply { side({ at(column.toFloat(), it) }, if (row == 0) 0f else edges[row - 1], seamEnd(row), start = true) }, line)
            }
        }
    }

    private fun left(column: Int, y: Float) = at(if (rtl) column + 1f else column.toFloat(), y)

    private fun right(column: Int, y: Float) = at(if (rtl) column.toFloat() else column + 1f, y)

    /** Filled and then outlined: the round joins of the outline soften the tips. */
    private fun solid(canvas: Canvas, path: Path, color: Int) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color }
        canvas.drawPath(path, paint)
        canvas.drawPath(path, paint.apply {
            style = Paint.Style.STROKE
            strokeWidth = 2 * soft
            strokeJoin = Paint.Join.ROUND
        })
    }

    private fun silhouette() = Path().apply {
        val round = 2 * (corner - soft).coerceAtLeast(0f)
        arcTo(RectF(soft, soft, soft + round, soft + round), 180f, 90f, true)
        arcTo(RectF(width - soft - round, soft, width - soft, soft + round), 270f, 90f, false)
        lineTo(width - soft, edge)
        for (i in columns downTo 1) arch(soft + i * (width - 2 * soft) / columns, soft + (i - 1) * (width - 2 * soft) / columns, edge)
        close()
    }

    private fun panel(row: Int, column: Int, drop: Float): Path {
        val from = if (row == 0) -2 * density else edges[row - 1]
        val to = edges[row]
        val path = Path().apply {
            moveTo(left(column, from), from)
            if (row == 0) lineTo(right(column, from), from) else arch(left(column, from), right(column, from), from)
            side({ right(column, it) }, from, to)
            lineTo(right(column, to), to + drop)
            arch(right(column, to), left(column, to), to + drop)
            side({ left(column, it) }, to, from)
            close()
        }
        if (row == 0) {
            val round = (corner - soft).coerceAtLeast(0f)
            val within = Path().apply {
                addRoundRect(RectF(soft, soft, width - soft, to + 2 * drop + depth), floatArrayOf(round, round, round, round, 0f, 0f, 0f, 0f), Path.Direction.CW)
            }
            path.op(within, Path.Op.INTERSECT)
        }
        return path
    }

    private fun Path.side(x: (Float) -> Float, from: Float, to: Float, start: Boolean = false) {
        for (k in 0..STEPS) {
            val y = from + (to - from) * k / STEPS
            if (k == 0 && start) moveTo(x(y), y) else lineTo(x(y), y)
        }
    }

    /** The lower end of a panel: a piece of a circle whose middle lies far below its tips. */
    private fun Path.arch(from: Float, to: Float, y: Float) {
        val half = (to - from) / 2
        val radius = (half * half + depth * depth) / (2 * depth)
        val sweep = Math.toDegrees(2 * asin((half / radius).toDouble())).toFloat()
        val middle = (from + to) / 2
        arcTo(RectF(middle - radius, y - depth, middle + radius, y - depth + 2 * radius), 270 - sweep / 2, sweep, false)
        lineTo(to, y)
    }

    companion object {
        private const val LEAN = 0.26f
        private const val STEPS = 12

        /** How far the round line around a panel reaches over its edge, in dp. */
        const val SOFT = 1.25f

        /** How deep the arch of a panel is, flatter in a place that is not [high]. */
        fun depth(panel: Float, high: Float, density: Float): Float = min(panel * 0.17f, high * 0.16f).coerceIn(12 * density, 18 * density)
    }
}
