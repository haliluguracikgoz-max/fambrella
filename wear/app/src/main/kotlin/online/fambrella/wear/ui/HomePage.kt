package online.fambrella.wear.ui

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.paint
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.painter.ColorPainter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnState
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.SurfaceTransformation
import androidx.wear.compose.material3.Text
import online.fambrella.watchlink.Member
import online.fambrella.watchlink.MemberState
import online.fambrella.watchlink.Question
import online.fambrella.watchlink.SosKind
import online.fambrella.wear.R
import online.fambrella.wear.core.AlertKind
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.FamilyStatus
import online.fambrella.wear.core.Phone
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.core.asker
import online.fambrella.wear.core.familyStatus
import online.fambrella.wear.core.isLow
import online.fambrella.wear.core.knownUntil
import online.fambrella.wear.core.staleSince
import online.fambrella.wear.text.age
import online.fambrella.wear.text.isolate
import online.fambrella.wear.text.line
import online.fambrella.wear.text.percent
import online.fambrella.wear.text.spoken
import online.fambrella.wear.text.title
import online.fambrella.wear.text.trouble
import online.fambrella.wear.text.whereabouts
import online.fambrella.wear.ui.theme.Body
import online.fambrella.wear.ui.theme.BusyUmbrella
import online.fambrella.wear.ui.theme.Face
import online.fambrella.wear.ui.theme.Ink
import online.fambrella.wear.ui.theme.Look
import online.fambrella.wear.ui.theme.Page
import online.fambrella.wear.ui.theme.PageScope
import online.fambrella.wear.ui.theme.Pill
import online.fambrella.wear.ui.theme.Sign
import online.fambrella.wear.ui.theme.Title
import online.fambrella.wear.ui.theme.Umbrella
import online.fambrella.wear.ui.theme.breakable
import online.fambrella.wear.ui.theme.buttonWidth
import online.fambrella.wear.ui.theme.fitted
import online.fambrella.wear.ui.theme.fitting
import online.fambrella.wear.ui.theme.type

/** An open question first, then "İyiyim", then SOS, then the family. An emergency comes before all of them. */
@Composable
fun HomePage(
    state: WatchState,
    now: Long,
    hold: Hold,
    on: (Event) -> Unit,
    openPerson: (memberId: String) -> Unit,
    openSos: () -> Unit,
    openAlert: (key: String) -> Unit = {},
    /** Set when notifications are not allowed: opens the page that asks for them. */
    openAllow: (() -> Unit)? = null,
    list: TransformingLazyColumnState = rememberTransformingLazyColumnState(),
) {
    val family = state.family ?: return
    val status = remember(family) { family.familyStatus() }
    val question = state.question
    // Whoever calls for help sees that first, and no "İyiyim": it would be taken for the all-clear.
    val calling = state.openEmergency != null
    Page(list) {
        if (calling) sos(state, hold, on, openSos)
        // Somebody needs help right now, and whoever opens the app must not have to look for it.
        members(status.members.filter { it.state == MemberState.SOS }, state, now, openPerson)
        alerts(state, openAlert)
        connection(state, now)
        if (question != null) question(question)
        if (!calling) {
            item("ok") { modifier, transformation ->
                OkButton(state.sayingOk, modifier, transformation) {
                    on(if (question != null) Event.AnswerQuestion(help = false) else Event.SayOk)
                }
            }
        }
        if (question != null) {
            item("help") { modifier, transformation ->
                Pill(
                    stringResource(R.string.help), { on(Event.AnswerQuestion(help = true)) }, modifier, transformation, Look.careful,
                    height = 48.dp,
                )
            }
        }
        if (!calling) sos(state, hold, on, openSos)
        family(state, status, now, openPerson)
        allow(openAllow)
    }
}

internal fun PageScope.allow(open: (() -> Unit)?) {
    if (open == null) return
    item("allow") { modifier, transformation ->
        Pill(stringResource(R.string.allow_title), open, modifier, transformation, icon = R.drawable.ic_bell_off)
    }
}

/** The way back to alerts that are still open, unless the page shows them already as a person or a question. */
internal fun PageScope.alerts(state: WatchState, open: (key: String) -> Unit) {
    val known = state.family?.members.orEmpty().filter { it.state == MemberState.SOS }.map { it.memberId }
    val rows = state.alerts.filter {
        it.kind in ROWS && !(it.kind == AlertKind.SOS && it.memberId in known)
    }
    items(rows, { "alert ${it.key}" }) { alert, modifier, transformation ->
        // Somebody who calls in secret must not light up in red here.
        val danger = alert.kind == AlertKind.SOS && !alert.silent || alert.kind == AlertKind.HELP
        val calls = alert.kind == AlertKind.SIREN || alert.kind == AlertKind.TIMER
        Pill(
            LocalResources.current.line(alert), { open(alert.key) }, modifier, transformation,
            if (danger) Look.careful else Look.quiet, if (calls) R.drawable.ic_ringing else R.drawable.ic_warning,
        )
    }
}

private val ROWS = setOf(AlertKind.SOS, AlertKind.HELP, AlertKind.SOS_CLOSED, AlertKind.SIREN, AlertKind.TIMER)

/** What stands between the watch and the phone, and how old the news is. Nothing while all is well. */
internal fun PageScope.connection(state: WatchState, now: Long) {
    // That everything is off does not grow old, as long as the phone is there to say something else.
    val stale = state.staleSince(now).takeUnless { state.off && state.phone == Phone.CONNECTED }
    val ending = state.endings.isNotEmpty()
    if (stale == null && !ending && !state.paused) return
    text("connection") {
        if (ending) {
            Sign(R.drawable.ic_retry, stringResource(R.string.sos_ending), Ink.warn)
            if (state.phone == Phone.AWAY) Body(stringResource(R.string.sos_ending_away), style = type.caption)
            return@text
        }
        when {
            state.phone == Phone.AWAY -> Sign(R.drawable.ic_device_off, stringResource(R.string.phone_away), Ink.warn)
            state.phone == Phone.NO_APP -> Sign(R.drawable.ic_download, stringResource(R.string.no_app_title), Ink.warn)
            state.paused -> {
                Sign(R.drawable.ic_paused, stringResource(R.string.state_paused), Ink.warn)
                Body(stringResource(R.string.paused_body), style = type.caption)
            }
        }
        if (stale != null) Body(LocalResources.current.age(stale, now), style = type.caption)
    }
}

private fun PageScope.question(question: Question) = text("question") {
    val asker = question.asker
    if (asker != null) Body(stringResource(R.string.alert_checkin, isolate(asker)), style = type.caption)
    Title(stringResource(if (asker != null) R.string.how_are_you else R.string.are_you_ok), style = type.title)
}

internal fun PageScope.sos(state: WatchState, hold: Hold, on: (Event) -> Unit, openSos: () -> Unit) =
    item("sos") { modifier, transformation ->
        SosButton(state, hold, openSos, { on(Event.StartSos(SosKind.SOS)) }, modifier, transformation)
    }

@Composable
fun OkButton(
    sending: Boolean,
    modifier: Modifier,
    transformation: SurfaceTransformation?,
    height: Dp = 64.dp,
    /** How much smaller than a title the word may get to stay on one line, before it takes two. */
    steps: Int = 5,
    onClick: () -> Unit,
) {
    val text = stringResource(R.string.ok)
    val sides = 14.dp
    val umbrella = 30.dp
    val room = buttonWidth() - sides * 2 - umbrella - 9.dp
    // One line wherever possible: this is the button that is read at a glance.
    val style = fitted(text, type.title, room, lines = 1, steps = steps, otherwise = type.heading)
    Pill(
        text, onClick, modifier, transformation, Look.main,
        height = height,
        style = style,
        sides = sides,
        lead = {
            if (sending) BusyUmbrella(Modifier.size(umbrella), Ink.onLight)
            else Umbrella(Modifier.size(umbrella), Ink.onLight)
        },
    )
}

/** Hold it to call for help. While help is on its way it says so and leads back to the live page. */
@Composable
fun SosButton(
    state: WatchState,
    hold: Hold,
    openSos: () -> Unit,
    start: () -> Unit,
    modifier: Modifier,
    transformation: SurfaceTransformation,
) {
    val running = state.openEmergency
    if (running != null) {
        Pill(LocalResources.current.title(running, state.phone), openSos, modifier, transformation, Look.emergency)
        return
    }
    val spoken = stringResource(R.string.sos)
    val hint = stringResource(R.string.sos_hint)
    Column(
        modifier
            .surface(Ink.sos, transformation)
            .holdForSos(hold, start, openSos)
            .semantics { role = Role.Button; contentDescription = "$spoken. $hint" }
            .heightIn(min = 52.dp)
            .padding(PaddingValues(horizontal = 18.dp, vertical = 6.dp)),
        Arrangement.Center,
        Alignment.CenterHorizontally,
    ) {
        Text(spoken, color = Ink.onLight, style = type.heading)
        Text(hint, color = Ink.onLight, style = type.caption, textAlign = TextAlign.Center)
    }
}

/** The ground of a Material button for something that takes the finger in its own way. */
@Composable
private fun Modifier.surface(color: Color, transformation: SurfaceTransformation, shape: Shape = RoundedCornerShape(percent = 50)): Modifier {
    val ground = remember(color, transformation, shape) { transformation.createContainerPainter(ColorPainter(color), shape) }
    return Modifier.graphicsLayer { with(transformation) { applyContainerTransformation() } }
        .then(this)
        .paint(ground, contentScale = ContentScale.FillBounds)
        .graphicsLayer { with(transformation) { applyContentTransformation() } }
        .clip(shape)
}

private fun PageScope.family(state: WatchState, status: FamilyStatus, now: Long, openPerson: (String) -> Unit) {
    if (status.members.isEmpty()) {
        text("family") { Body(stringResource(R.string.only_you)) }
        return
    }
    if (status.members.all { it.state == MemberState.SOS }) return
    text("family") {
        Title(
            // Not while the wearer is the one who is not, nor while an alert says otherwise.
            stringResource(
                if (status.allFine && state.openEmergency == null && state.worry == null) R.string.everyone_fine else R.string.family,
            ),
            Modifier.padding(top = 10.dp, bottom = 2.dp),
            type.label,
            Ink.soft,
        )
    }
    members(status.members.filter { it.state != MemberState.SOS }, state, now, openPerson)
}

private fun PageScope.members(members: List<Member>, state: WatchState, now: Long, openPerson: (String) -> Unit) =
    items(members, { it.memberId }) { member, modifier, transformation ->
        MemberRow(member, state, now, modifier, transformation) { openPerson(member.memberId) }
    }

/** Nothing new comes from their phones. */
private val SILENT = setOf(MemberState.UNREACHABLE, MemberState.OFF, MemberState.PAUSED)

@Composable
private fun MemberRow(
    member: Member,
    state: WatchState,
    now: Long,
    modifier: Modifier,
    transformation: SurfaceTransformation,
    open: () -> Unit,
) {
    val res = LocalResources.current
    val sos = member.state == MemberState.SOS
    val spoken = stringResource(R.string.spoken_open_person)
    // A name is never torn. Where one of its words is too long for the line, the face gives way.
    val name = member.name.breakable()
    val face = if (fitting(name, type.label, buttonWidth() - 71.dp, steps = 6) != null) 38.dp else 28.dp
    val room = buttonWidth() - face - 27.dp
    Button(
        onClick = open,
        // Says what the row does. The doing is the button's.
        modifier = modifier.semantics { onClick(spoken, null) },
        colors = if (sos) Look.careful else Look.quiet,
        shape = RoundedCornerShape(28.dp),
        contentPadding = PaddingValues(start = 9.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
        transformation = transformation,
    ) {
        Face(
            member.memberId, member.name, member.colorIndex, face,
            dimmed = member.state in SILENT,
            badge = sign(member.state), badgeColor = signColor(member.state),
        )
        Column(Modifier.weight(1f).padding(start = 10.dp)) {
            // A long name takes the whole line, and the battery goes below it.
            FlowRow(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, itemVerticalAlignment = Alignment.CenterVertically) {
                Text(name, Modifier.padding(end = 6.dp), Ink.text, style = fitted(name, type.label, room - 6.dp, steps = 6))
                // One that is full enough is no news here. The page of the person always shows it.
                if (member.battery?.isLow == true) Box(Modifier.padding(end = 8.dp)) { Charge(member) }
            }
            val trouble = res.trouble(member)
            val line = trouble ?: res.whereabouts(member, state.knownUntil(now))
            if (line != null) {
                val color = if (sos) Ink.sosText else if (trouble != null) Ink.warn else Ink.soft
                Text(line, color = color, style = fitted(line, type.caption, room))
            }
        }
    }
}

/** How full the battery is. It is read aloud as a sentence, which also says whether it is charging. */
@Composable
fun Charge(member: Member, sign: Boolean = false) {
    val battery = member.battery ?: return
    val res = LocalResources.current
    val color = if (battery.isLow) Ink.warn else Ink.soft
    val spoken = res.spoken(battery)
    Row(Modifier.semantics(mergeDescendants = true) { contentDescription = spoken }, verticalAlignment = Alignment.CenterVertically) {
        if (sign && battery.charging) Icon(painterResource(R.drawable.ic_charging), null, Modifier.size(13.dp), tint = color)
        Text(res.percent(battery), color = color, style = type.caption)
    }
}

@DrawableRes
fun sign(state: MemberState): Int? = when (state) {
    MemberState.SOS -> R.drawable.ic_warning
    MemberState.UNREACHABLE -> R.drawable.ic_unreached
    MemberState.OFF -> R.drawable.ic_device_off
    MemberState.LOW_BATTERY -> R.drawable.ic_battery_low
    MemberState.PAUSED -> R.drawable.ic_pause
    MemberState.OK, MemberState.HIDDEN, MemberState.UNKNOWN -> null
}

/** Whoever has switched it off is not in trouble. */
fun signColor(state: MemberState): Color = when (state) {
    MemberState.SOS -> Ink.sos
    MemberState.PAUSED -> Ink.soft
    else -> Ink.warn
}
