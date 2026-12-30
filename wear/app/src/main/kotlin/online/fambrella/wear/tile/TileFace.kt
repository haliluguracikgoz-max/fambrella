package online.fambrella.wear.tile

import android.content.ComponentName
import android.content.res.Resources
import android.graphics.Paint
import android.graphics.Typeface
import android.view.View
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.DimensionBuilders.ContainerDimension
import androidx.wear.protolayout.DimensionBuilders.dp
import androidx.wear.protolayout.DimensionBuilders.expand
import androidx.wear.protolayout.LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.LayoutElementBuilders.VERTICAL_ALIGN_CENTER
import androidx.wear.protolayout.layout.androidImageResource
import androidx.wear.protolayout.layout.basicImage
import androidx.wear.protolayout.layout.box
import androidx.wear.protolayout.layout.column
import androidx.wear.protolayout.layout.imageResource
import androidx.wear.protolayout.layout.row
import androidx.wear.protolayout.layout.spacer
import androidx.wear.protolayout.material3.ButtonColors
import androidx.wear.protolayout.material3.ColorScheme
import androidx.wear.protolayout.material3.MaterialScope
import androidx.wear.protolayout.material3.Typography
import androidx.wear.protolayout.material3.primaryLayout
import androidx.wear.protolayout.material3.text
import androidx.wear.protolayout.material3.textEdgeButton
import androidx.wear.protolayout.modifiers.LayoutModifier
import androidx.wear.protolayout.modifiers.background
import androidx.wear.protolayout.modifiers.clickable
import androidx.wear.protolayout.modifiers.clip
import androidx.wear.protolayout.modifiers.contentDescription
import androidx.wear.protolayout.modifiers.padding
import androidx.wear.protolayout.modifiers.semanticsRole
import androidx.wear.protolayout.ModifiersBuilders.SEMANTICS_ROLE_BUTTON
import androidx.wear.protolayout.types.LayoutColor
import androidx.wear.protolayout.types.argb
import androidx.wear.protolayout.types.layoutString
import online.fambrella.watchlink.MemberState
import online.fambrella.wear.R
import online.fambrella.wear.core.AlertKind
import online.fambrella.wear.core.Emergency
import online.fambrella.wear.core.NoticeKind
import online.fambrella.wear.core.Phone
import online.fambrella.wear.core.SosStage
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.core.asker
import online.fambrella.wear.core.familyStatus
import online.fambrella.wear.core.shortName
import online.fambrella.wear.core.someoneInDanger
import online.fambrella.wear.core.stage
import online.fambrella.wear.core.staleSince
import online.fambrella.wear.text.age
import online.fambrella.wear.text.body
import online.fambrella.wear.text.headline
import online.fambrella.wear.text.isolate
import online.fambrella.wear.text.reach
import online.fambrella.wear.text.title
import online.fambrella.wear.ui.MainActivity
import online.fambrella.wear.ui.color
import online.fambrella.wear.ui.theme.Ink

private val Color.tile: LayoutColor get() = toArgb().argb

internal val tileColors = ColorScheme(
    primary = Ink.text.tile,
    onPrimary = Ink.onLight.tile,
    surfaceContainer = Ink.card.tile,
    onSurface = Ink.text.tile,
    onSurfaceVariant = Ink.soft.tile,
    background = Ink.ground.tile,
    onBackground = Ink.text.tile,
    error = Ink.sos.tile,
    onError = Ink.onLight.tile,
)

/** One line about the family, the white button, and the red one along the edge. The same places on every day. */
internal fun MaterialScope.familyTile(state: WatchState, now: Long, words: Resources, main: ComponentName): LayoutElement {
    val open = clickable(ActionBuilders.launchAction(main), TileTap.APP)
    val emergency = state.openEmergency
    if (state.family == null) return withoutFamily(state, words, main)
    val head = headOf(state, words)
    val line = lineOf(state, now, words)
    return primaryLayout(
        onClick = open,
        titleSlot = {
            val title = balanced(head.text, head.short)
            text(title.text.layoutString, color = head.color, maxLines = 2, scalable = title.grows)
        },
        mainSlot = {
            // On a small watch every bit of height goes to the button.
            val height = if (deviceConfiguration.screenHeightDp < 225) expand() else dp(68f)
            when {
                // Whoever calls for help is asked nothing. The tile says how far it got.
                emergency != null -> newsOf(emergency, state, words)
                line == null -> okButton(words, height)
                else -> column(
                    text(line.text.layoutString, typography = line.typography, color = line.color, maxLines = 1),
                    spacer(height = dp(5f)),
                    okButton(words, height),
                    width = expand(),
                    height = expand(),
                    horizontalAlignment = HORIZONTAL_ALIGN_CENTER,
                )
            }
        },
        bottomSlot = { sosButton(words, main) },
    )
}

private class Line(
    val text: String,
    val color: LayoutColor,
    val typography: Int = Typography.BODY_SMALL,
    /** With less of the name, where the whole does not fit. */
    val short: String = text,
)

private fun headOf(state: WatchState, words: Resources): Line {
    val question = state.question
    val emergency = state.openEmergency
    val concern = state.concern
    val family = checkNotNull(state.family)
    val worst = family.familyStatus().attention.firstOrNull()
    return when {
        emergency != null -> Line(words.title(emergency, state.phone), Ink.sosText.tile)
        question?.asker != null && !state.someoneInDanger -> {
            val name = question.asker.orEmpty()
            fun asks(who: String) = words.getString(R.string.alert_checkin, isolate(who))
            Line(asks(name), Ink.soft.tile, short = asks(family.shortName(name)))
        }
        else -> Line(
            words.headline(state),
            when {
                state.someoneInDanger -> Ink.sosText
                concern != null || worst != null -> Ink.warn
                else -> Ink.text
            }.tile,
            // The server's own words can be long. Then the name alone has to do, and the colour.
            short = concern?.name?.takeIf { concern.kind == AlertKind.HELP && worst?.state != MemberState.SOS }?.let(family::shortName)
                ?: words.headline(state, family::shortName),
        )
    }
}

/** The two who are closest to helping, or why there is nobody yet: in a whole sentence where there is room for one. */
private fun MaterialScope.newsOf(emergency: Emergency, state: WatchState, words: Resources): LayoutElement {
    val sizes = SIZES.filterValues { it <= 16f }
    val large = deviceConfiguration.fontScale
    val lines = emergency.people.take(2).map { person ->
        val short = state.family?.shortName(person.name) ?: person.name
        // What became of the call matters more than the end of a long name.
        val names = sequenceOf(person.name, short) + (short.length - 2 downTo 2).asSequence().map { short.take(it).trimEnd() + "…" }
        val line = names.map { words.getString(R.string.person_state, isolate(it), words.reach(person.state)) }
            .run { firstOrNull { widthOf(it, sizes.values.last()) <= mainWidth } ?: last() }
        val grown = sizes.entries.firstOrNull { widthOf(line, it.value) * large <= mainWidth }?.key
        text(
            line.layoutString, typography = grown ?: typeFor(line, mainWidth, sizes),
            color = color(person.state).tile, maxLines = 1, scalable = grown != null,
        )
    }
    val whole = words.body(emergency, state.phone).orEmpty()
    // Large letters move the lines apart as well.
    val most = if (large > 1.1f) 3 else 4
    val grows = linesOf(whole, large) <= most
    val sentence = if (grows || linesOf(whole, 1f) <= most) whole else when (emergency.stage(state.phone)) {
        SosStage.WAITING_FOR_PHONE -> words.getString(R.string.phone_away)
        SosStage.NO_ANSWER -> words.getString(R.string.no_data_title)
        SosStage.REFUSED -> words.getString(R.string.sos_refused_body)
        else -> whole
    }
    val news = lines.ifEmpty { listOf(text(sentence.layoutString, color = Ink.soft.tile, maxLines = most, scalable = grows)) }
    return column(
        *news.flatMap { listOf(spacer(height = dp(4f)), it) }.drop(1).toTypedArray(),
        width = expand(),
        horizontalAlignment = HORIZONTAL_ALIGN_CENTER,
    )
}

/** On how many lines of the main part [text] will stand, as far as that can be told beforehand. */
private fun MaterialScope.linesOf(text: String, scale: Float): Int {
    var lines = 1
    var line = ""
    for (word in text.split(' ')) {
        val longer = if (line.isEmpty()) word else "$line $word"
        if (widthOf(longer, TITLE) * scale <= mainWidth) line = longer
        else {
            lines++
            line = word
        }
    }
    return lines
}

/** [grows]: with the text size of the watch. A tile cuts off what does not fit, so some words must not. */
private class Fit(val text: String, val grows: Boolean)

/** The first of [texts] that fits, on two lines of about the same length instead of a long one and a single word below it. */
private fun MaterialScope.balanced(
    vararg texts: String,
    size: Float = TITLE,
    room: Float = deviceConfiguration.screenWidthDp * 0.71f,
): Fit {
    val large = deviceConfiguration.fontScale
    for (scale in setOf(large, 1f)) for (text in texts) {
        fun width(part: String) = widthOf(part, size) * scale
        if (width(text) <= room) return Fit(text, scale == large)
        val (first, second) = text.indices.filter { text[it] == ' ' }
            .map { text.substring(0, it) to text.substring(it + 1) }
            .minByOrNull { (first, second) -> maxOf(width(first), width(second)) } ?: continue
        if (maxOf(width(first), width(second)) <= room) return Fit("$first$SLACK\n$second$SLACK", scale == large)
    }
    return Fit(texts.last(), grows = false)
}

/** The text size of the title of a tile. */
private const val TITLE = 14f

/** A thin space at the end of a line: where the width comes out as whole pixels, the watch cuts the last letters off without it. */
private const val SLACK = '\u2009'

/** Above the button, at most one line: what became of the last tap, the open question, or how old all this is. */
private fun MaterialScope.lineOf(state: WatchState, now: Long, words: Resources): Line? {
    val notice = state.notice
    val stale = state.staleSince(now)
    return when {
        state.sayingOk -> Line(words.getString(R.string.tile_sending), Ink.soft.tile)
        notice?.kind == NoticeKind.OK_SENT -> {
            // "Ailen iyi olduğunu biliyor" where there is room for it, otherwise just "Haber verildi".
            val whole = words.getString(R.string.done_ok)
            val fits = widthOf(whole, 12f) * deviceConfiguration.fontScale <= mainWidth
            Line(if (fits) whole else words.getString(R.string.done_answered), Ink.safe.tile)
        }
        notice != null && !notice.good -> Line(words.getString(R.string.tile_failed), Ink.warn.tile)
        // Without who is asking, which has to make room for an emergency, the question would be a riddle.
        state.question != null && !state.someoneInDanger -> {
            val asked = if (state.question?.asker != null) R.string.how_are_you else R.string.are_you_ok
            Line(words.getString(asked), Ink.text.tile, Typography.TITLE_LARGE)
        }
        stale != null -> Line(words.age(stale, now), Ink.soft.tile)
        else -> null
    }
}

/** How wide the main part of a tile is. */
private val MaterialScope.mainWidth: Float get() = deviceConfiguration.screenWidthDp * 0.85f

/** A tile cannot measure its text by itself. The font differs a little from watch to watch, hence the reserve. */
private fun widthOf(text: String, size: Float): Float {
    val paint = Paint().apply { typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL); textSize = 100f }
    return paint.measureText(text) * size / 100 * 1.08f
}

/** The biggest type in which [text] stays on one line of [room], else the smallest. */
private fun typeFor(text: String, room: Float, sizes: Map<Int, Float> = SIZES): Int =
    sizes.entries.firstOrNull { widthOf(text, it.value) <= room }?.key ?: Typography.LABEL_SMALL

private val SIZES = linkedMapOf(
    Typography.LABEL_LARGE to 20f, Typography.TITLE_LARGE to 18f, Typography.TITLE_MEDIUM to 16f,
    Typography.LABEL_MEDIUM to 15f, Typography.TITLE_SMALL to 14f, Typography.LABEL_SMALL to 13f,
)

private fun MaterialScope.okButton(words: Resources, height: ContainerDimension): LayoutElement {
    val ok = words.getString(R.string.ok)
    val parts = listOf(
        protoLayoutScope.basicImage(imageResource(androidImageResource(R.drawable.umbrella_on_light)), dp(30f), dp(30f)),
        spacer(width = dp(9f)),
        text(ok.layoutString, typography = typeFor(ok, mainWidth - 24 - 39), color = Ink.onLight.tile, scalable = false),
    )
    // The watch draws a row in the direction of its own language, which need not be the one of the words.
    val mirrored = words.configuration.layoutDirection != Resources.getSystem().configuration.layoutDirection
    return box(
        row(*(if (mirrored) parts.reversed() else parts).toTypedArray(), verticalAlignment = VERTICAL_ALIGN_CENTER),
        width = expand(),
        height = height,
        modifier = LayoutModifier.contentDescription(ok).semanticsRole(SEMANTICS_ROLE_BUTTON)
            .clickable(clickable(id = TileTap.OK)).background(Ink.text.tile).clip(shapes.full),
        horizontalAlignment = HORIZONTAL_ALIGN_CENTER,
        verticalAlignment = VERTICAL_ALIGN_CENTER,
    )
}

/** Leads to the page where the button has to be held. A tile is touched by accident too easily to send anything itself. */
private fun MaterialScope.sosButton(words: Resources, main: ComponentName): LayoutElement {
    val extra = mapOf(MainActivity.EXTRA_SOS to ActionBuilders.booleanExtra(true))
    return textEdgeButton(
        onClick = clickable(ActionBuilders.launchAction(main, extra), TileTap.SOS),
        modifier = LayoutModifier.contentDescription(words.getString(R.string.spoken_open_sos)),
        colors = ButtonColors(Ink.sos.tile, Ink.onLight.tile, Ink.onLight.tile, Ink.onLight.tile),
    ) { text(words.getString(R.string.sos).layoutString) }
}

/** Signed out, not installed, or nothing heard from the phone yet: what is missing, and the button that helps. */
private fun MaterialScope.withoutFamily(state: WatchState, words: Resources, main: ComponentName): LayoutElement {
    val installed = state.phone != Phone.NO_APP
    val message = when {
        state.signedOut -> R.string.signed_out_title
        !installed -> R.string.no_app_title
        state.phone == Phone.AWAY -> R.string.phone_away
        else -> R.string.loading
    }
    val help = when {
        state.signedOut -> phoneButton(words.getString(R.string.open_on_phone), TileTap.OPEN_ON_PHONE)
        !installed -> phoneButton(words.getString(R.string.no_app_button), TileTap.INSTALL)
        else -> null
    }
    // Arabic letters are taller: with the usual size the button below them would lose its lower edge on a small watch.
    val tall = words.configuration.layoutDirection == View.LAYOUT_DIRECTION_RTL && deviceConfiguration.screenHeightDp < 225
    val (typography, size) = when {
        help == null -> Typography.TITLE_LARGE to 18f
        tall -> Typography.TITLE_SMALL to 14f
        else -> Typography.TITLE_MEDIUM to 16f
    }
    val said = balanced(words.getString(message), size = size, room = mainWidth - 8)
    val text = box(
        text(said.text.layoutString, color = Ink.text.tile, maxLines = 3, typography = typography, scalable = said.grows),
        width = expand(),
        modifier = LayoutModifier.padding(4f, 0f, 4f, 0f),
        horizontalAlignment = HORIZONTAL_ALIGN_CENTER,
    )
    return primaryLayout(
        onClick = clickable(ActionBuilders.launchAction(main), TileTap.APP),
        titleSlot = { text(words.getString(R.string.app_name).layoutString, color = Ink.soft.tile) },
        mainSlot = {
            if (help == null) text
            else column(text, spacer(height = dp(if (tall) 4f else 8f)), help, width = expand(), horizontalAlignment = HORIZONTAL_ALIGN_CENTER)
        },
        // Without a family there is nobody to call for help. While only the phone is missing, there may be.
        bottomSlot = if (help == null) ({ sosButton(words, main) }) else null,
    )
}

private fun MaterialScope.phoneButton(label: String, tap: String): LayoutElement =
    box(
        text(
            label.layoutString, color = Ink.onLight.tile, maxLines = 2, scalable = false,
            typography = typeFor(label, mainWidth - 28, SIZES.filterValues { it <= 16f }),
        ),
        width = expand(),
        height = dp(50f),
        modifier = LayoutModifier.contentDescription(label).semanticsRole(SEMANTICS_ROLE_BUTTON)
            .clickable(clickable(id = tap)).background(Ink.text.tile).clip(shapes.full).padding(14f, 0f, 14f, 0f),
        horizontalAlignment = HORIZONTAL_ALIGN_CENTER,
        verticalAlignment = VERTICAL_ALIGN_CENTER,
    )
