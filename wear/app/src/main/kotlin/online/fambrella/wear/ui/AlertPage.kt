package online.fambrella.wear.ui

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.LocalReduceMotion
import androidx.wear.compose.material3.Icon
import java.util.Locale
import online.fambrella.watchlink.ActionKind
import online.fambrella.wear.R
import online.fambrella.wear.core.Alert
import online.fambrella.wear.core.AlertKind
import online.fambrella.wear.core.Ask
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.text.body
import online.fambrella.wear.text.text
import online.fambrella.wear.text.title
import online.fambrella.wear.ui.theme.Answer
import online.fambrella.wear.ui.theme.Body
import online.fambrella.wear.ui.theme.EDGE
import online.fambrella.wear.ui.theme.EdgeRing
import online.fambrella.wear.ui.theme.Face
import online.fambrella.wear.ui.theme.Ink
import online.fambrella.wear.ui.theme.Look
import online.fambrella.wear.ui.theme.Page
import online.fambrella.wear.ui.theme.PageScope
import online.fambrella.wear.ui.theme.Pill
import online.fambrella.wear.ui.theme.Sign
import online.fambrella.wear.ui.theme.Title
import online.fambrella.wear.ui.theme.Umbrella
import online.fambrella.wear.ui.theme.Upper
import online.fambrella.wear.ui.theme.breakable
import online.fambrella.wear.ui.theme.bySentence
import online.fambrella.wear.ui.theme.fitting
import online.fambrella.wear.ui.theme.lineWidth
import online.fambrella.wear.ui.theme.textWidth
import online.fambrella.wear.ui.theme.type

/** Who wants what, and the answer: a face, a sentence, and as few buttons as possible. */
@Composable
fun AlertPage(alert: Alert, state: WatchState, now: Long, on: (Event) -> Unit, openSos: () -> Unit) {
    val answer = { help: Boolean -> on(Event.AnswerAlert(alert.key, help)) }
    val close = { on(Event.CloseAlert(alert.key)) }
    when (alert.kind) {
        AlertKind.CHECKIN, AlertKind.CHECKIN_LOUD -> Asked(alert, state, answer)
        AlertKind.SIREN -> Siren(alert) { answer(false) }
        AlertKind.SOS, AlertKind.HELP -> InDanger(alert, on)
        AlertKind.TIMER -> TimerDue(alert, state, now, on)
        AlertKind.SOS_CLOSED -> Closed(alert, on, openSos, close)
        AlertKind.SOS_OVER -> Over(alert, close)
    }
}

/** Who it is about. When nobody in particular asks, it is the umbrella that does. */
@Composable
private fun Who(alert: Alert, size: Dp) {
    val name = alert.name
    if (name != null) Face(alert.memberId, name, alert.colorIndex, size) else Umbrella(Modifier.size(size))
}

/** Both answers are in sight whatever the language and the text size. Only the words above them scroll. */
@Composable
private fun Asked(alert: Alert, state: WatchState, answer: (help: Boolean) -> Unit) {
    val title = LocalResources.current.title(alert)
    val why = LocalResources.current.body(alert)
    val height = okHeight()
    val sending = state.isBusy { it == Ask.AnswerAlert(alert.key) }
    val small = isSmall()
    // Large letters leave room for one of the two: then why an answer did not get through matters more than the question.
    val troubleOnly = alert.problem != null && small && LocalDensity.current.fontScale > 1.1f
    val style = if (alert.problem != null && small) type.heading else type.title
    val highest = LocalConfiguration.current.screenHeightDp.dp * EDGE + with(LocalDensity.current) { style.lineHeight.toDp() } / 2
    val short = fitting(title, style, lineWidth(highest), lines = 1, steps = 0) != null
    Box(Modifier.fillMaxSize()) {
        Page(
            clock = false,
            answer = Answer(stringResource(R.string.help), Look.careful) { answer(true) },
            upper = Upper(height) { OkButton(sending, it, null, height, steps = 9) { answer(false) } },
        ) {
            text("who", room, { Who(alert, 28.dp) }, wide = small && !short) {
                if (!troubleOnly) {
                    // Rather a little smaller on one line than on two, of which large letters push one behind the button.
                    val whole = if (small && !short) fitting(title, style, topLine(type.label), lines = 1, steps = 8) else null
                    Title(title, style = whole ?: style, first = if (small && !short) topLine(style) else textWidth())
                }
                // Why an answer did not get through matters more than who asked, and there is no room for both.
                if (alert.problem != null) Trouble(alert, above = if (small) 0.dp else 6.dp) else why?.let { Body(it, style = type.caption) }
            }
        }
        if (alert.kind == AlertKind.CHECKIN_LOUD) AlertRing(alert, Ink.sun)
    }
}

@Composable
private fun Siren(alert: Alert, answer: () -> Unit) {
    val res = LocalResources.current
    val large = !isSmall()
    val style = if (large) type.heading else type.label
    // Large letters leave no room for the face, and the sentence begins where the glass is narrow.
    val tight = LocalDensity.current.fontScale > 1.1f
    Box(Modifier.fillMaxSize()) {
        Page(clock = false, answer = Answer(stringResource(R.string.im_here), Look.main, big = large, answer)) {
            text("who", room, { Who(alert, 36.dp) }) {
                Title(res.title(alert), style = style, steps = 2, first = if (tight) topLine(style) else textWidth())
                if (alert.problem != null) Trouble(alert)
                else res.body(alert)?.let { Body(it, Modifier.padding(top = 2.dp), Ink.text) }
            }
        }
        AlertRing(alert, Ink.sun)
    }
}

@Composable
private fun isSmall(): Boolean = LocalConfiguration.current.screenHeightDp < 210

/** "İyiyim" where a second answer lies below it. */
@Composable
private fun okHeight(): Dp = maxOf(if (isSmall()) 48.dp else 56.dp, with(LocalDensity.current) { type.title.lineHeight.toDp() } + 14.dp)

/** Somebody needs help: what to know first, and every way to help. */
@Composable
private fun InDanger(alert: Alert, on: (Event) -> Unit) {
    val res = LocalResources.current
    val title = res.title(alert)
    val style = headline(title)
    val why = res.body(alert)
    val ways = if (alert.kind == AlertKind.HELP) helpChoices(alert, on) else sosChoices(alert, on)
    // In a silent one everything has to be read before anything is done.
    val helpFirst = !alert.silent && ways.size > 1 && isLong(why)
    Box(Modifier.fillMaxSize()) {
        Page(clock = false) {
            text("who", picture = { Who(alert, if (style == type.heading) 28.dp else 36.dp) }) {
                // In a silent one the title says what not to do, and whoever reads only one line must read that one.
                Title(title, style = style, color = if (alert.silent) Ink.sosText else Ink.text, steps = 5)
                if (why != null && !helpFirst) Body(why, Modifier.padding(top = 2.dp))
                if (alert.coming) {
                    // Only without a word of the phone it is certain that they know.
                    val note = alert.note
                    if (note == null) Sign(R.drawable.ic_coming, stringResource(R.string.done_coming), Ink.safe, Modifier.padding(top = 6.dp))
                    else Body(note.bySentence(), Modifier.padding(top = 6.dp), Ink.text, type.caption)
                }
                Trouble(alert)
            }
            choices(ways, why.takeIf { helpFirst })
        }
        AlertRing(alert, Ink.sos)
    }
}

/** The server's own words can be long. Then the title gets smaller, so that the way to help stays in sight. */
@Composable
private fun headline(title: String): TextStyle =
    if (fitting(title.breakable(), type.title, textWidth(), lines = 2, steps = 2) != null) type.title else type.heading

/** Would push the button that helps out of sight. */
@Composable
private fun isLong(why: String?): Boolean =
    why != null && fitting(why.breakable(), type.body, textWidth(), lines = linesIn(40.dp, type.body), steps = 0) == null

/** Two lines at the usual text size, one of large or of Arabic letters. */
@Composable
private fun linesIn(height: Dp, style: TextStyle): Int =
    with(LocalDensity.current) { ((height + 0.5.dp) / style.lineHeight.toDp()).toInt() }.coerceAtLeast(1)

/** One way to go on. Either [text] or [label] says what it does. */
private class Choice(val key: String, val text: Int, val icon: Int? = null, val label: String? = null, val go: () -> Unit)

/** The first one is the one to take. A [why] that is long comes only after it. */
private fun PageScope.choices(all: List<Choice>, why: String? = null) = all.forEachIndexed { i, choice ->
    item(choice.key) { modifier, transformation ->
        Pill(
            choice.label ?: stringResource(choice.text), choice.go, modifier, transformation,
            if (i == 0) Look.main else Look.quiet, choice.icon,
        )
    }
    if (i == 0 && why != null) text("why") { Body(why, Modifier.padding(vertical = 4.dp)) }
}

private fun sosChoices(alert: Alert, on: (Event) -> Unit): List<Choice> {
    val coming = Choice("coming", R.string.im_coming, R.drawable.ic_coming) { on(Event.AnswerAlert(alert.key)) }
        .takeIf { !alert.coming && alert.yesToken != null }
    val map = alert.link?.let { Choice("map", R.string.show_map, R.drawable.ic_map) { on(Event.Open(it)) } }
    // Whoever goes to somebody in hiding has to know first where that is.
    return listOfNotNull(if (alert.silent) map else coming, call(alert, on), if (alert.silent) coming else map, close(alert, on))
}

/** The server's own buttons first, then what is always possible. */
private fun helpChoices(alert: Alert, on: (Event) -> Unit): List<Choice> {
    val own = alert.actions.map { action ->
        val icon = when (action.kind) {
            ActionKind.DIAL -> R.drawable.ic_phone
            ActionKind.LINK -> R.drawable.ic_device
            ActionKind.SERVER, ActionKind.OTHER -> null
        }
        Choice("own ${action.id}", 0, icon, action.label) {
            when (action.kind) {
                ActionKind.DIAL -> on(Event.Open("tel:${action.phone}"))
                ActionKind.LINK -> on(Event.Open(action.link.orEmpty()))
                ActionKind.SERVER, ActionKind.OTHER -> on(Event.AnswerAlert(alert.key, action = action.id))
            }
        }
    }
    val open = alert.link?.takeIf { link -> alert.actions.none { it.link == link } }
        ?.let { Choice("open", R.string.open_on_phone, R.drawable.ic_device) { on(Event.Open(it)) } }
    return own + listOfNotNull(call(alert, on), open, close(alert, on))
}

private fun call(alert: Alert, on: (Event) -> Unit): Choice? =
    alert.phone?.let { Choice("call", R.string.call_from_phone, R.drawable.ic_phone) { on(Event.Open("tel:$it")) } }

private fun close(alert: Alert, on: (Event) -> Unit) = Choice("close", R.string.close) { on(Event.CloseAlert(alert.key)) }

/**
 * The time that is left runs down along the edge. At zero the others are told, but the answers stay: "İyiyim" then calls
 * off the alarm.
 */
@Composable
private fun TimerDue(alert: Alert, state: WatchState, now: Long, on: (Event) -> Unit) {
    val why = LocalResources.current.body(alert)
    val due = alert.due
    val left = if (due == null) 0L else (due - now).coerceAtLeast(0L)
    val ok = { on(Event.AnswerAlert(alert.key)) }
    val more = alert.actions.firstOrNull()
    val height = okHeight()
    val sending = state.isBusy { it == Ask.AnswerAlert(alert.key) }
    Box(Modifier.fillMaxSize()) {
        Page(
            clock = false,
            answer = if (more == null) Answer(stringResource(R.string.ok), Look.main, onClick = ok)
            else Answer(more.label, Look.quiet) { on(Event.AnswerAlert(alert.key, action = more.id)) },
            upper = if (more == null) null else Upper(height) { OkButton(sending, it, null, height, steps = 9, onClick = ok) },
        ) {
            text("time", room, if (due != null) ({ Countdown(left, room) }) else null, lowered = true) {
                // Why an answer did not get through matters more than what the ring and the buttons say already.
                val title = LocalResources.current.title(alert)
                val large = if (due == null) fitting(title, type.title, textWidth(), lines = 1, steps = 6) else null
                if (alert.problem != null) Trouble(alert, above = 0.dp)
                else {
                    // Without the countdown above it the title stands where the ring leaves little room.
                    val alone = due != null && LocalDensity.current.fontScale > 1.1f
                    Title(title, style = large ?: type.label, first = if (alone) topLine(type.label) else textWidth())
                }
            }
            if (why != null) text("why") { Body(why, style = type.caption) }
        }
        if (due != null) EdgeRing(Ink.sun, 5.dp, track = Ink.line, length = { left / (due - alert.at).coerceAtLeast(1).toFloat() })
    }
}

/** The largest thing on the page, as far as the answers leave [room] for it and for one line below it. */
@Composable
private fun Countdown(left: Long, room: Dp) {
    val most = type.display
    val size = with(LocalDensity.current) { (room - type.label.lineHeight.toDp() - 6.dp).toSp().value / DIGITS }
        .coerceIn(type.title.fontSize.value, most.fontSize.value)
    Title(countdown(left), style = most.copy(fontSize = size.sp, lineHeight = (size * DIGITS).sp))
}

/** How high a line of Figtree is by itself. With less than that Compose adds the rest again. */
private const val DIGITS = 1.2f

private fun countdown(ms: Long): String {
    val seconds = (ms + 999) / 1000
    return String.format(Locale.ROOT, "%d:%02d", seconds / 60, seconds % 60)
}

/** An SOS is over, but the person has not said that they are safe. This is not the moment for an umbrella. */
@Composable
private fun Closed(alert: Alert, on: (Event) -> Unit, openSos: () -> Unit, close: () -> Unit) {
    val res = LocalResources.current
    val own = alert.own
    val why = res.body(alert)
    val ways = listOfNotNull(call(alert, on), close(alert, on))
    val helpFirst = !own && ways.size > 1 && isLong(why)
    Page {
        text("closed", picture = { Icon(painterResource(R.drawable.ic_warning), null, Modifier.size(30.dp), tint = Ink.warn) }) {
            Title(res.title(alert), style = headline(res.title(alert)))
            if (why != null && !helpFirst) Body(why, Modifier.padding(top = 2.dp))
        }
        if (own) {
            // Somebody else has ended it. Whoever still needs help must not have to look for the way.
            item("sos") { modifier, transformation ->
                Pill(stringResource(R.string.sos), { openSos(); close() }, modifier, transformation, Look.emergency)
            }
            item("close") { modifier, transformation -> Pill(stringResource(R.string.close), close, modifier, transformation) }
        } else {
            choices(ways, why.takeIf { helpFirst })
        }
    }
}

@Composable
private fun Over(alert: Alert, close: () -> Unit) {
    val res = LocalResources.current
    Page(answer = Answer(stringResource(R.string.close), Look.quiet, onClick = close)) {
        text("over", room, { Umbrella(Modifier.size(if (isSmall()) 36.dp else 44.dp)) }) {
            Title(res.title(alert), Modifier.padding(top = 4.dp), type.title)
            res.body(alert)?.let { Body(it) }
        }
    }
}

/** Why the last answer did not get through. The button stays, so the next touch tries again. */
@Composable
private fun Trouble(alert: Alert, above: Dp = 6.dp) {
    val problem = alert.problem ?: return
    Sign(R.drawable.ic_warning, LocalResources.current.text(problem), Ink.warn, Modifier.padding(top = above))
}

/** Lights the edge of the glass, slower than once a second, until the wearer has noticed. */
@Composable
private fun AlertRing(alert: Alert, color: Color) {
    // What scrolls below must not shine through while the light is low.
    EdgeRing(Ink.ground, 5.dp)
    if (alert.seen || alert.quiet || LocalReduceMotion.current) return EdgeRing(color, 5.dp)
    val glow by rememberInfiniteTransition(label = "ring").animateFloat(
        1f, 0.25f, infiniteRepeatable(tween(700, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "glow",
    )
    EdgeRing(color, 5.dp, Modifier.graphicsLayer { alpha = glow })
}
