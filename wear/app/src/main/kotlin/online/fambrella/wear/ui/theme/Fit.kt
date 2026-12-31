package online.fambrella.wear.ui.theme

import android.content.res.Configuration
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.Hyphens
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.EdgeButtonSize
import kotlin.math.ceil
import kotlin.math.sqrt

/** How much of a page's width words may take, to keep clear of the curve. */
internal const val TEXT_PART = 0.86f

/** Nothing on this watch is smaller, whatever the text size. */
private val SMALLEST = 13.dp

/** What the glass leaves free on either side of a button. */
@Composable
fun sideMargin(): Dp = (LocalConfiguration.current.screenWidthDp * 0.052f).dp

@Composable
fun buttonWidth(): Dp = LocalConfiguration.current.screenWidthDp.dp - sideMargin() * 2

@Composable
fun textWidth(): Dp = buttonWidth() * TEXT_PART

/** How wide a line may be whose middle is [y] below the upper end of the glass, clear of a ring along the edge. */
@Composable
internal fun lineWidth(y: Dp): Dp {
    val glass = LocalConfiguration.current
    if (!glass.isScreenRound) return textWidth()
    val radius = glass.screenWidthDp / 2f
    val inside = radius - 9f
    val up = (radius - y.value).coerceIn(0f, inside)
    return minOf(textWidth(), (2 * sqrt(inside * inside - up * up)).dp)
}

/** The room for words inside an [EdgeButton], worked out like the library does it for itself. */
@Composable
internal fun edgeWidth(size: EdgeButtonSize): Dp {
    val screen = LocalConfiguration.current.screenWidthDp.toFloat()
    val height = if (size == EdgeButtonSize.Medium) 70f else 56f
    val half = (58f + (height - 46f) * 1.42f) / 2
    val chord = sqrt(screen * screen / 4 - (screen / 2 - 3f - half).let { it * it })
    return (2 * (chord - 20f - (height - half)) - 1f).dp
}

/**
 * [style], or up to [steps] sp smaller, so that every word of [text] stays whole in [room], the whole text on at most
 * [lines] lines and the first of them within [first]. Null when that does not help.
 */
@Composable
fun fitting(
    text: String,
    style: TextStyle,
    room: Dp,
    lines: Int = Int.MAX_VALUE,
    steps: Int = 2,
    first: Dp = room,
): TextStyle? {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    return remember(text, style, room, lines, steps, first, measurer, density) {
        with(density) {
            val width = room.roundToPx()
            style.smaller(steps, this).firstOrNull { size ->
                if (!measurer.keepsWords(text, size, width)) return@firstOrNull false
                if (lines == Int.MAX_VALUE && first >= room) return@firstOrNull true
                val whole = measurer.measure(text, size, constraints = Constraints(maxWidth = width))
                whole.lineCount <= lines && whole.width(0) <= first.toPx()
            }
        }
    }
}

/**
 * [style], or up to [steps] sp smaller, so that the edge of the glass cuts no line of [text] and there are at most [lines],
 * when it stands in the middle of the screen below something [above] high. The smallest of them where nothing helps.
 */
@Composable
fun standing(text: String, style: TextStyle, above: Dp, lines: Int, steps: Int = 6): TextStyle {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val glass = LocalConfiguration.current
    val room = textWidth()
    return remember(text, style, above, lines, steps, glass, room, measurer, density) {
        with(density) {
            val width = room.roundToPx()
            val sizes = style.smaller(steps, this)
            sizes.firstOrNull { size ->
                if (!measurer.keepsWords(text, size, width)) return@firstOrNull false
                val whole = measurer.measure(text, size, constraints = Constraints(maxWidth = width))
                val top = (glass.screenHeightDp.dp.toPx() + above.toPx() - whole.size.height) / 2
                val letter = size.fontSize.toPx()
                whole.lineCount <= lines && (0 until whole.lineCount).all { line ->
                    val base = top + whole.getLineBaseline(line)
                    val free = minOf(glass.widthAt((base - letter * 0.8f).toDp()), glass.widthAt((base + letter * 0.2f).toDp()))
                    whole.width(line).toDp() <= free
                }
            } ?: sizes.last()
        }
    }
}

/** How wide the glass is [y] below its upper end, a little away from the edge. */
private fun Configuration.widthAt(y: Dp): Dp {
    val margin = 3f
    if (!isScreenRound) return if (y.value in margin..screenHeightDp - margin) (screenWidthDp - 2 * margin).dp else 0.dp
    val inside = screenWidthDp / 2f - margin
    val away = screenWidthDp / 2f - y.value
    return (2 * sqrt((inside * inside - away * away).coerceAtLeast(0f))).dp
}

/** This style, and up to [steps] smaller ones. */
private fun TextStyle.smaller(steps: Int, density: Density): List<TextStyle> {
    val full = fontSize.value
    val least = minOf(full, with(density) { SMALLEST.toSp().value })
    return (0..steps).map { (full - it).coerceAtLeast(least) }.distinct().map { if (it == full) this else sized(it) }
}

/** Whether no word is wider than [width]. Words that belong together are tied by a no-break space and count as one. */
private fun TextMeasurer.keepsWords(text: String, style: TextStyle, width: Int): Boolean =
    text.split(BREAKS).filter { it.length > 5 }.all { measure(it, style, softWrap = false).size.width <= width }

private fun TextLayoutResult.width(line: Int): Float = getLineRight(line) - getLineLeft(line)

/** Lines come closer together as the letters get smaller. */
private fun TextStyle.sized(size: Float): TextStyle = copy(fontSize = size.sp, lineHeight = (lineHeight.value * size / fontSize.value).sp)

/** Where a line may end: at a space, and where [breakable] allows it. */
private val BREAKS = Regex("[ \n\u200B]")

private val HYPHENATED = Regex("\\p{L}+(-\\p{L}+)+")

/**
 * Lets a line end behind the hyphen of a name like "Maximilian-Alexander". The system would tear one of its halves instead.
 * A short word like "peut-être" stays whole.
 */
internal fun String.breakable(): String =
    replace(HYPHENATED) { if (it.value.length > 12) it.value.replace("-", "-\u200B") else it.value }

private val SENTENCE = Regex("(?<=\\p{L}{3}[.!?؟]) (?=\\S)")

/** Every sentence on a line of its own. On the round glass "Em" at the end of a line reads like a mistake. */
internal fun String.bySentence(): String = replace(SENTENCE, "\n")

/** [style] made smaller where that helps, and where nothing helps [otherwise]: the full size, with the long words split at a hyphen. */
@Composable
fun fitted(
    text: String,
    style: TextStyle,
    room: Dp,
    lines: Int = Int.MAX_VALUE,
    steps: Int = 2,
    otherwise: TextStyle = style.copy(hyphens = Hyphens.Auto),
): TextStyle = fitting(text, style, room, lines, steps) ?: otherwise

/** With a line break behind as many words as fit into [first]. */
@Composable
fun String.brokenAfter(first: Dp, style: TextStyle): String {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    return remember(this, first, style, measurer, density) {
        val room = with(density) { first.toPx() }
        val end = indices.lastOrNull { this[it] == ' ' && measurer.measure(substring(0, it), style, softWrap = false).size.width <= room }
        if (end == null || end <= indexOf('\n')) this else replaceRange(end, end + 1, "\n")
    }
}

/** As wide as its longest line, not as wide as it may be: a sign in front of it then stands right beside the words. */
@Composable
fun Modifier.snug(text: String, style: TextStyle, room: Dp): Modifier {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val width = remember(text, style, room, measurer, density) {
        with(density) {
            val lines = measurer.measure(text, style, constraints = Constraints(maxWidth = room.roundToPx()))
            (ceil((0 until lines.lineCount).maxOf { lines.getLineRight(it) - lines.getLineLeft(it) }) + 2).toDp()
        }
    }
    return widthIn(max = width)
}
