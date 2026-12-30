package online.fambrella.wear.ui.theme

import androidx.annotation.DrawableRes
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.scrollable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnItemScope
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnScope
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnState
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonColors
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.EdgeButtonSize
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.ScrollIndicator
import androidx.wear.compose.material3.SurfaceTransformation
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.TransformationSpec
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight

/**
 * The answer an alert asks for. It lies along the lower edge of the glass and is always in sight: what does not fit
 * above it scrolls behind it. For a word or two only, the curve leaves no room for more.
 */
class Answer(val text: String, val colors: ButtonColors, val big: Boolean = false, val onClick: () -> Unit)

/** The better of two answers, right above the [Answer] and just as fixed. */
class Upper(val height: Dp, val button: @Composable (Modifier) -> Unit)

private class AnswerLook(val size: EdgeButtonSize, val style: TextStyle) {
    /** From the lower edge of the glass to a little above the button. */
    val room: Dp get() = if (size == EdgeButtonSize.Medium) 80.dp else 66.dp
}

/** One line in the low button wherever that is possible, else two close ones; the high button only where even they do not fit. */
@Composable
private fun look(answer: Answer): AnswerLook {
    val low = EdgeButtonSize.Small
    val high = EdgeButtonSize.Medium
    val room = edgeWidth(low)
    // The low button leaves 42 dp for words.
    val close = type.label.let { if (it.lineHeight.value > 21f) it.copy(lineHeight = 21.sp) else it }
    val two = with(LocalDensity.current) { close.lineHeight.toDp() } * 2 <= 42.dp
    val line = if (answer.big) null else fitting(answer.text, type.label, room, lines = 1, steps = 6)
    val lines = if (answer.big || line != null || !two) null else fitting(answer.text, close, room, lines = 2, steps = 3)
    return when {
        line != null -> AnswerLook(low, line)
        lines != null -> AnswerLook(low, lines)
        else -> AnswerLook(high, fitted(answer.text, type.label, edgeWidth(high), lines = 2, steps = 6))
    }
}

/**
 * Every page is one list: it scrolls with the finger and the crown, follows the curve of the glass at both ends and
 * grows with the text size. A page with a ring along the edge goes without the [clock], which would break the ring.
 */
@Composable
fun Page(
    state: TransformingLazyColumnState = rememberTransformingLazyColumnState(),
    gap: Dp = 6.dp,
    clock: Boolean = true,
    answer: Answer? = null,
    upper: Upper? = null,
    content: PageScope.() -> Unit,
) {
    val spec = rememberTransformationSpec()
    val height = LocalConfiguration.current.screenHeightDp.dp
    val top = height * if (clock) 0.15f else EDGE
    val look = answer?.let { look(it) }
    val pinned = look?.let { it.room + if (upper != null) upper.height + FADE else 0.dp }
    val bottom = pinned ?: (height * 0.2f)
    val least = height * EDGE
    // The list holds on to what is in its middle. When something comes in while the page stands at its top, that would push
    // the first lines out of the glass, and they are the ones that say what is going on.
    SideEffect {
        val laidOut = state.layoutInfo.totalItemsCount > 0
        if (laidOut && !state.canScrollBackward && !state.isScrollInProgress) state.requestScrollToItem(0, TO_THE_TOP)
    }
    ScreenScaffold(
        state,
        contentPadding = PaddingValues(start = sideMargin(), end = sideMargin(), top = least, bottom = pinned ?: least),
        timeText = if (clock) null else ({}),
        // Beside the ring, not on it.
        scrollIndicator = { ScrollIndicator(state, Modifier.align(Alignment.CenterEnd).padding(end = if (clock) 0.dp else 6.dp)) },
    ) { padding ->
        TransformingLazyColumn(
            state = state,
            contentPadding = padding,
            verticalArrangement = Arrangement.spacedBy(gap, Alignment.CenterVertically),
        ) { PageScope(this, spec, top, bottom, height - top - bottom, lower = if (clock) 0.dp else height * 0.05f).content() }
        if (answer != null && look != null) Pinned(answer, look, upper, state)
    }
}

/** Where a page without a clock begins, as a part of its height. */
internal const val EDGE = 0.07f

/** An offset no page reaches: the list stops at its first line. */
private const val TO_THE_TOP = -1_000_000

/** What scrolls behind the fixed buttons fades out over this height before it reaches them. */
private val FADE = 8.dp

@Composable
private fun BoxScope.Pinned(answer: Answer, look: AnswerLook, upper: Upper?, list: TransformingLazyColumnState) {
    val ground = Modifier.drawBehind {
        val fade = FADE.toPx()
        drawRect(Brush.verticalGradient(listOf(Color.Transparent, Ink.ground), 0f, fade), size = Size(size.width, fade))
        drawRect(Ink.ground, Offset(0f, fade), Size(size.width, size.height - fade))
    }
    // They cover half the glass. A finger that begins there turns the page all the same.
    val turn = Modifier.scrollable(list, Orientation.Vertical, reverseDirection = true)
    Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().then(turn).then(ground), horizontalAlignment = Alignment.CenterHorizontally) {
        upper?.button?.invoke(Modifier.padding(start = sideMargin(), top = FADE, end = sideMargin(), bottom = 4.dp).fillMaxWidth())
        EdgeButton(answer.onClick, buttonSize = look.size, colors = answer.colors) {
            Text(answer.text, style = look.style, textAlign = TextAlign.Center)
        }
    }
}

@Stable
class PageScope internal constructor(
    private val list: TransformingLazyColumnScope,
    private val spec: TransformationSpec,
    private val top: Dp,
    private val bottom: Dp,
    /** The height that is in sight without scrolling. */
    val room: Dp,
    /** Words without a picture above them start this much lower, where the glass is wide enough for a line. */
    private val lower: Dp,
) {
    /** [content] gets the modifier and the transformation that let it shrink towards the edges of the glass. */
    fun item(key: Any? = null, content: @Composable (Modifier, SurfaceTransformation) -> Unit) =
        list.item(key = key) { content(shape(), SurfaceTransformation(spec)) }

    /** Two of the same key would stop the app. Of them only the first is shown. */
    fun <T> items(all: List<T>, key: (T) -> Any, content: @Composable (T, Modifier, SurfaceTransformation) -> Unit) {
        val each = all.distinctBy(key)
        list.items(each.size, { key(each[it]) }) { i -> content(each[i], shape(), SurfaceTransformation(spec)) }
    }

    /**
     * Words. They stay narrower than the buttons to keep clear of the curve, and are never shrunk. The [picture] above
     * them gives way where both together are higher than [room]. Without one, words that need the room move up towards the
     * edge, unless their first line is too [wide] for that.
     */
    fun text(
        key: Any? = null,
        room: Dp = Dp.Infinity,
        picture: (@Composable () -> Unit)? = null,
        lowered: Boolean = picture != null,
        wide: Boolean = false,
        words: @Composable () -> Unit,
    ) = list.item(key = key) {
        val start = if (lowered) lower else 0.dp
        PictureAndWords(Modifier.fillMaxWidth(TEXT_PART).minimumVerticalContentPadding(top, bottom), room, start, wide, picture, words)
    }

    /** How wide the first line of the page may be when there is no picture above it: up there the glass is narrow. */
    @Composable
    fun topLine(style: TextStyle): Dp = lineWidth(top + lower + with(LocalDensity.current) { style.lineHeight.toDp() } / 2)

    @Composable
    private fun TransformingLazyColumnItemScope.shape(): Modifier =
        Modifier.fillMaxWidth().transformedHeight(this, spec)
            .minimumVerticalContentPadding(ButtonDefaults.minimumVerticalListContentPadding)
}

@Composable
private fun PictureAndWords(
    modifier: Modifier, room: Dp, lower: Dp, stay: Boolean, picture: (@Composable () -> Unit)?, words: @Composable () -> Unit,
) =
    Layout(
        listOf(
            { picture?.invoke() },
            { Column(horizontalAlignment = Alignment.CenterHorizontally) { words() } },
        ),
        modifier,
    ) { (above, below), constraints ->
        val loose = constraints.copy(minWidth = 0, minHeight = 0)
        val text = below.first().measure(loose)
        val gap = 4.dp.roundToPx()
        val limit = if (room == Dp.Infinity) Int.MAX_VALUE else room.roundToPx()
        val image = above.firstOrNull()?.measure(loose)?.takeIf { it.height + gap + text.height <= limit }
        // Rather a little higher than out of sight at the lower end.
        val start = when {
            image != null -> image.height + gap
            stay -> lower.roundToPx()
            else -> lower.roundToPx().coerceAtMost((limit - text.height).coerceAtLeast(0))
        }
        layout(constraints.maxWidth, start + text.height) {
            image?.placeRelative((constraints.maxWidth - image.width) / 2, 0)
            text.placeRelative((constraints.maxWidth - text.width) / 2, start)
        }
    }

/** Lets something that is no button shrink and fade towards the edges of the glass like the buttons do. */
fun Modifier.shrink(transformation: SurfaceTransformation): Modifier =
    graphicsLayer { with(transformation) { applyContainerTransformation() } }
        .graphicsLayer { with(transformation) { applyContentTransformation() } }

/** The colours a button can have. White is the one thing to do on a page; red is an emergency. */
object Look {
    val main @Composable get() = look(Ink.text, Ink.onLight)
    val quiet @Composable get() = look(Ink.card, Ink.text)
    val emergency @Composable get() = look(Ink.sos, Ink.onLight)
    val careful @Composable get() = look(Ink.sosSoft, Ink.sosText)

    @Composable
    private fun look(container: Color, content: Color): ButtonColors = ButtonDefaults.buttonColors(
        containerColor = container,
        contentColor = content,
        secondaryContentColor = content,
        iconColor = content,
        disabledContainerColor = container,
        disabledContentColor = content,
    )
}

private val ICON = 22.dp

/** A full-width button. Its height grows with its text. */
@Composable
fun Pill(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    transformation: SurfaceTransformation? = null,
    colors: ButtonColors = Look.quiet,
    @DrawableRes icon: Int? = null,
    height: Dp = 52.dp,
    style: TextStyle? = null,
    sides: Dp = 16.dp,
    lead: (@Composable () -> Unit)? = null,
    below: String? = null,
) {
    val led = lead != null || icon != null
    val gap = if (led) 9.dp else 0.dp
    val room = buttonWidth() - sides * 2 - if (led) ICON + gap else 0.dp
    val look = style ?: fitted(text, type.label, room, lines = 1, otherwise = fitted(text, type.label, room, steps = 6))
    Button(
        onClick = onClick,
        modifier = modifier.heightIn(min = height),
        colors = colors,
        shape = RoundedCornerShape(percent = 50),
        contentPadding = PaddingValues(horizontal = sides, vertical = 7.dp),
        transformation = transformation,
    ) {
        Row(Modifier.fillMaxWidth(), Arrangement.Center, Alignment.CenterVertically) {
            if (lead != null) lead() else if (icon != null) Icon(painterResource(icon), null, Modifier.size(ICON))
            // Beside a sign everything begins at the same edge.
            val align = if (led) TextAlign.Start else TextAlign.Center
            Column(Modifier.padding(start = gap), horizontalAlignment = if (led) Alignment.Start else Alignment.CenterHorizontally) {
                Text(text, Modifier.snug(text, look, room), style = look, textAlign = align)
                if (below != null) {
                    val small = fitted(below, type.caption, room)
                    Text(below, Modifier.snug(below, small, room), Ink.soft, style = small, textAlign = align)
                }
            }
        }
    }
}

/** [first]: how wide the first line may be, where the glass is narrower than the page. If need be it ends a word earlier. */
@Composable
fun Title(
    text: String,
    modifier: Modifier = Modifier,
    style: TextStyle = type.heading,
    color: Color = Ink.text,
    /** Rather smaller than with a word torn in two. */
    steps: Int = 6,
    first: Dp = textWidth(),
) {
    val room = textWidth()
    val said = text.breakable()
    val clear = fitting(said, style, room, steps = steps, first = first)
    val look = clear ?: fitted(said, style, room, steps = steps)
    val words = if (clear == null && first < room) said.brokenAfter(first, look) else said
    Text(words, modifier.semantics { heading() }, color, style = look, textAlign = TextAlign.Center)
}

@Composable
fun Body(text: String, modifier: Modifier = Modifier, color: Color = Ink.soft, style: TextStyle = type.body) {
    val said = text.breakable()
    Text(said, modifier, color, style = fitted(said, style, textWidth()), textAlign = TextAlign.Center)
}

/** A sign and a few words, for states: colour never stands alone. */
@Composable
fun Sign(@DrawableRes icon: Int, text: String, color: Color, modifier: Modifier = Modifier, room: Dp = textWidth()) {
    val words = room - 19.dp
    val said = text.breakable()
    val style = fitted(said, type.caption, words)
    Row(modifier, Arrangement.spacedBy(4.dp), Alignment.CenterVertically) {
        Icon(painterResource(icon), null, Modifier.size(15.dp), tint = color)
        Text(said, Modifier.snug(said, style, words), color, style = style)
    }
}
