package online.fambrella.wear.ui

import androidx.annotation.DrawableRes
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.LocalReduceMotion
import androidx.wear.compose.material3.Text
import online.fambrella.watchlink.EndReason
import online.fambrella.watchlink.Reach
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.SosPerson
import online.fambrella.wear.R
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.Phone
import online.fambrella.wear.core.SosStage
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.core.emergencyNumber
import online.fambrella.wear.core.stage
import online.fambrella.wear.text.body
import online.fambrella.wear.text.reach
import online.fambrella.wear.text.title
import online.fambrella.wear.ui.theme.Body
import online.fambrella.wear.ui.theme.EdgeRing
import online.fambrella.wear.ui.theme.Face
import online.fambrella.wear.ui.theme.Ink
import online.fambrella.wear.ui.theme.Look
import online.fambrella.wear.ui.theme.Page
import online.fambrella.wear.ui.theme.PageScope
import online.fambrella.wear.ui.theme.Pill
import online.fambrella.wear.ui.theme.Sign
import online.fambrella.wear.ui.theme.Title
import online.fambrella.wear.ui.theme.breakable
import online.fambrella.wear.ui.theme.buttonWidth
import online.fambrella.wear.ui.theme.fitted
import online.fambrella.wear.ui.theme.fitting
import online.fambrella.wear.ui.theme.shrink
import online.fambrella.wear.ui.theme.type

/** The button to hold, and below it the quieter ways to get help. */
@Composable
fun SosPage(
    state: WatchState,
    hold: Hold,
    on: (Event) -> Unit,
    openSilent: () -> Unit,
    callEmergency: () -> Unit,
) = Page(gap = 8.dp) {
    text("sos") {
        SosCircle(hold) { on(Event.StartSos(SosKind.SOS)) }
        Spacer(Modifier.height(6.dp))
        Title(stringResource(R.string.sos_hint), style = type.label)
        if (state.phone == Phone.AWAY) {
            Body(stringResource(R.string.sos_waiting_body), Modifier.padding(top = 4.dp), style = type.caption)
        }
    }
    item("silent") { modifier, transformation ->
        Pill(stringResource(R.string.sos_silent), openSilent, modifier, transformation, icon = R.drawable.ic_silent)
    }
    emergencyCall(state, callEmergency)
}

@Composable
private fun SosCircle(hold: Hold, start: () -> Unit) {
    val size = (LocalConfiguration.current.screenHeightDp * 0.5f).dp
    val spoken = stringResource(R.string.sos)
    val hint = stringResource(R.string.sos_hint)
    Box(
        Modifier.size(size).clip(CircleShape).background(Ink.sosSoft)
            .holdForSos(hold, start) {}
            .semantics { role = Role.Button; contentDescription = "$spoken. $hint" }
            .padding(7.dp).background(Ink.sos, CircleShape),
        Alignment.Center,
    ) { Text(spoken, color = Ink.onLight, style = type.display) }
}

/** [instead]: in the place of an SOS that would reach nobody. */
internal fun PageScope.emergencyCall(state: WatchState, call: () -> Unit, instead: Boolean = false) =
    item("call") { modifier, transformation ->
        Pill(
            stringResource(R.string.call_emergency, state.emergencyNumber), call, modifier, transformation,
            if (instead) Look.emergency else Look.quiet, R.drawable.ic_phone,
        )
    }

/**
 * What a silent SOS is, how to send it without looking, and where it ends. Once it is out nothing on this watch shows it,
 * not even here.
 */
@Composable
fun SilentPage(send: () -> Unit) = Page(gap = 8.dp) {
    text("title") {
        Title(stringResource(R.string.sos_silent))
        Body(stringResource(R.string.sos_silent_body), Modifier.padding(top = 2.dp))
    }
    item("send") { modifier, transformation ->
        SilentButton(send, modifier, transformation)
    }
    text("tip") { Body(stringResource(R.string.sos_silent_tip), Modifier.padding(top = 4.dp)) }
    text("end") { Body(stringResource(R.string.sos_silent_end), Modifier.padding(top = 4.dp)) }
}

/** The wearer's own SOS while it runs. A closed ring means it is out; a wandering one means it is still trying. */
@Composable
fun LivePage(
    state: WatchState,
    /** This watch locks itself when it is taken off, so whoever says "I am safe" on it is the wearer. */
    canEnd: Boolean,
    end: (EndReason) -> Unit,
    endOnPhone: () -> Unit,
    callEmergency: () -> Unit,
) {
    val emergency = state.openEmergency ?: return
    val stage = emergency.stage(state.phone)
    val out = stage == SosStage.SENT || stage == SosStage.SMS
    val res = LocalResources.current
    Box(Modifier.fillMaxSize()) {
        Page(clock = false) {
            text("title", lowered = true) {
                Title(res.title(emergency, state.phone), style = type.title, steps = 5, first = topLine(type.title))
                res.body(emergency, state.phone)?.let { Body(it, Modifier.padding(top = 4.dp)) }
            }
            // Somebody outside the family has no id, and two of them may have the same name.
            items(emergency.people.withIndex().toList(), { (i, person) -> person.memberId ?: "${person.name} $i" }) { (_, person), modifier, transformation ->
                PersonReached(person, state, modifier.shrink(transformation))
            }
            if (!out) emergencyCall(state, callEmergency)
            if (!emergency.left && !emergency.accepted) {
                item("cancel") { modifier, transformation ->
                    Pill(stringResource(R.string.sos_cancel), { end(EndReason.MISTAKE) }, modifier, transformation)
                }
            } else if (canEnd) {
                item("safe") { modifier, transformation ->
                    Pill(stringResource(R.string.im_safe), { end(EndReason.SAFE) }, modifier, transformation, Look.main, R.drawable.ic_check)
                }
                item("mistake") { modifier, transformation ->
                    Pill(stringResource(R.string.by_mistake), { end(EndReason.MISTAKE) }, modifier, transformation)
                }
            } else {
                item("phone") { modifier, transformation ->
                    Pill(stringResource(R.string.sos_end_on_phone), endOnPhone, modifier, transformation, Look.main, R.drawable.ic_device)
                }
            }
            if (out) emergencyCall(state, callEmergency)
        }
        if (out) EdgeRing(Ink.sos, 5.dp) else TryingRing()
    }
}

@Composable
private fun TryingRing() {
    if (LocalReduceMotion.current) return EdgeRing(Ink.sos, 5.dp, track = Ink.sosSoft, length = { 0.22f })
    val turn by rememberInfiniteTransition(label = "trying").animateFloat(
        0f, 1f, infiniteRepeatable(tween(2_400, easing = LinearEasing)), label = "turn",
    )
    EdgeRing(Ink.sos, 5.dp, track = Ink.sosSoft, from = { turn }, length = { 0.22f })
}

@Composable
private fun PersonReached(person: SosPerson, state: WatchState, modifier: Modifier) {
    val member = state.family?.members?.find { it.memberId == person.memberId }
    Row(
        modifier.padding(12.dp, 3.dp, 4.dp, 3.dp).semantics(mergeDescendants = true) {},
        Arrangement.spacedBy(10.dp),
        Alignment.CenterVertically,
    ) {
        val name = person.name.breakable()
        // A long name needs the room more than the face does.
        val face = if (fitting(name, type.label, buttonWidth() - 58.dp, steps = 6) != null) 32.dp else 24.dp
        Face(person.memberId, person.name, member?.colorIndex ?: 0, face)
        Column(Modifier.weight(1f)) {
            val room = buttonWidth() - 26.dp - face
            Text(name, color = Ink.text, style = fitted(name, type.label, room, steps = 6))
            Sign(sign(person.state), LocalResources.current.reach(person.state), color(person.state), room = room)
        }
    }
}

@DrawableRes
private fun sign(reach: Reach): Int = when (reach) {
    Reach.COMING -> R.drawable.ic_coming
    Reach.SEEN -> R.drawable.ic_seen
    Reach.REACHED -> R.drawable.ic_ringing
    Reach.SMS -> R.drawable.ic_text
    Reach.UNREACHED -> R.drawable.ic_unreached
}

fun color(reach: Reach): Color = when (reach) {
    Reach.COMING, Reach.SEEN -> Ink.safe
    Reach.REACHED, Reach.SMS -> Ink.soft
    Reach.UNREACHED -> Ink.warn
}

/** One question before the family stands down: a wet sleeve must not end an SOS. [told]: they know of it already. */
@Composable
fun EndPage(reason: EndReason, told: Boolean, end: () -> Unit) {
    val answer = when {
        !told -> R.string.sos_cancel
        reason == EndReason.SAFE -> R.string.im_safe
        else -> R.string.by_mistake
    }
    Page {
        text("question") {
            Title(stringResource(R.string.sos_end_title), style = type.title)
            if (told) Body(stringResource(R.string.sos_end_body), Modifier.padding(top = 4.dp))
        }
        item("end") { modifier, transformation -> Pill(stringResource(answer), end, modifier, transformation, Look.main) }
    }
}
