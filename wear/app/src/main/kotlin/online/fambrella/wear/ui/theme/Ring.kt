package online.fambrella.wear.ui.theme

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * A line along the edge of the glass, round or square. It starts at the top and runs clockwise, like every clock,
 * also in Arabic. [from] and [length] are parts of the whole way round.
 */
@Composable
fun EdgeRing(
    color: Color,
    width: Dp,
    modifier: Modifier = Modifier,
    track: Color? = null,
    from: () -> Float = { 0f },
    length: () -> Float = { 1f },
) {
    val round = LocalConfiguration.current.isScreenRound
    Canvas(modifier.fillMaxSize()) {
        val stroke = Stroke(width.toPx(), cap = StrokeCap.Round)
        val inset = width.toPx() / 2
        val box = Rect(Offset(inset, inset), Size(size.width - 2 * inset, size.height - 2 * inset))
        val part = length().coerceIn(0f, 1f)
        val start = from()
        if (round) {
            if (track != null) drawArc(track, 0f, 360f, false, box.topLeft, box.size, style = stroke)
            if (part > 0f) drawArc(color, -90f + 360f * start, 360f * part, false, box.topLeft, box.size, style = stroke)
        } else {
            val corner = 28.dp.toPx()
            val whole = Path().apply { fromTopCentre(box, corner) }
            if (track != null) drawPath(whole, track, style = stroke)
            val measure = PathMeasure().apply { setPath(whole, true) }
            val a = start.mod(1f) * measure.length
            val b = a + part * measure.length
            val piece = Path()
            measure.getSegment(a, minOf(b, measure.length), piece, true)
            if (b > measure.length) measure.getSegment(0f, b - measure.length, piece, true)
            if (part > 0f) drawPath(piece, color, style = stroke)
        }
    }
}

private fun Path.fromTopCentre(box: Rect, corner: Float) {
    val c = corner.coerceAtMost(minOf(box.width, box.height) / 2)
    moveTo(box.center.x, box.top)
    lineTo(box.right - c, box.top)
    arcTo(Rect(box.right - 2 * c, box.top, box.right, box.top + 2 * c), -90f, 90f, false)
    lineTo(box.right, box.bottom - c)
    arcTo(Rect(box.right - 2 * c, box.bottom - 2 * c, box.right, box.bottom), 0f, 90f, false)
    lineTo(box.left + c, box.bottom)
    arcTo(Rect(box.left, box.bottom - 2 * c, box.left + 2 * c, box.bottom), 90f, 90f, false)
    lineTo(box.left, box.top + c)
    arcTo(Rect(box.left, box.top, box.left + 2 * c, box.top + 2 * c), 180f, 90f, false)
    close()
}
