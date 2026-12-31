package online.fambrella.wear.ui.theme

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.LinearEasing
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.wear.compose.foundation.LocalReduceMotion

/** The mark, exactly as in brand/src/mark-small.svg: 96 units wide, cut with wider gaps so that it stays clear when small. */
private object Mark {
    const val GRID = 96f
    val panels = listOf(
        "M45 4.96L45 9.56A3 3 0 0 1 43.96 11.82A49.17 49.17 0 0 0 27.14 44.96A1.4 1.4 0 0 1 24.99 46.03" +
            "A19.75 19.75 0 0 0 5.34 45.13A1.4 1.4 0 0 1 3.31 43.72A45 45 0 0 1 44.13 4.17A0.8 0.8 0 0 1 45 4.96Z",
        "M48.67 16.85A43.17 43.17 0 0 1 62.88 45.42A1.4 1.4 0 0 1 60.8 46.75A26.1 26.1 0 0 0 35.2 46.75" +
            "A1.4 1.4 0 0 1 33.12 45.42A43.17 43.17 0 0 1 47.33 16.85A1 1 0 0 1 48.67 16.85Z",
        "M51.87 4.17A45 45 0 0 1 92.69 43.72A1.4 1.4 0 0 1 90.66 45.13A19.75 19.75 0 0 0 71.01 46.03" +
            "A1.4 1.4 0 0 1 68.86 44.96A49.17 49.17 0 0 0 52.04 11.82A3 3 0 0 1 51 9.56L51 4.96A0.8 0.8 0 0 1 51.87 4.17Z",
    ).map(::path)
    val handle = path(
        "M42.58 50.14A20.1 20.1 0 0 1 53.42 50.14A0.8 0.8 0 0 1 54 50.91L54 73.19A18 18 0 0 1 18 73.19" +
            "A6 6 0 0 1 30 73.19A6 6 0 0 0 42 73.19L42 50.91A0.8 0.8 0 0 1 42.58 50.14Z",
    )

    private fun path(data: String): Path = PathParser().parsePathString(data).toPath()
}

/** The panel of the mark that is lit. */
private const val RIGHT = 2

/**
 * The umbrella with one panel in the accent colour. Never mirrored, not even in Arabic.
 * [open] is 0 for a folded umbrella and 1 for an open one.
 */
@Composable
fun Umbrella(modifier: Modifier = Modifier, ink: Color = Ink.text, lit: Int = RIGHT, open: () -> Float = { 1f }) {
    Canvas(modifier) {
        val spread = open()
        scale(size.width / Mark.GRID, size.height / Mark.GRID, Offset.Zero) {
            drawPath(Mark.handle, ink)
            // Folded, the canopy hangs narrow and long around the pole.
            scale(0.24f + 0.76f * spread, 1.22f - 0.22f * spread, Offset(48f, 4f)) {
                Mark.panels.forEachIndexed { i, panel -> drawPath(panel, if (i == lit) Ink.sun else ink) }
            }
        }
    }
}

/** The light goes round from panel to panel while something is on its way. */
@Composable
fun BusyUmbrella(modifier: Modifier = Modifier, ink: Color = Ink.text) {
    if (LocalReduceMotion.current) return Umbrella(modifier, ink)
    val turn by rememberInfiniteTransition(label = "busy").animateFloat(
        initialValue = 0f,
        targetValue = Mark.panels.size.toFloat(),
        animationSpec = infiniteRepeatable(tween(900, easing = LinearEasing), RepeatMode.Restart),
        label = "lit",
    )
    Umbrella(modifier, ink, lit = turn.toInt().coerceAtMost(Mark.panels.lastIndex))
}
