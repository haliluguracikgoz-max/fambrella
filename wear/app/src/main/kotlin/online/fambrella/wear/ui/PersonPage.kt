package online.fambrella.wear.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import online.fambrella.watchlink.Member
import online.fambrella.watchlink.MemberState
import online.fambrella.wear.R
import online.fambrella.wear.core.AlertKind
import online.fambrella.wear.core.Ask
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.core.knownUntil
import online.fambrella.wear.text.trouble
import online.fambrella.wear.text.whereabouts
import online.fambrella.wear.ui.theme.Body
import online.fambrella.wear.ui.theme.BusyUmbrella
import online.fambrella.wear.ui.theme.Face
import online.fambrella.wear.ui.theme.Ink
import online.fambrella.wear.ui.theme.Look
import online.fambrella.wear.ui.theme.Page
import online.fambrella.wear.ui.theme.Pill
import online.fambrella.wear.ui.theme.Sign
import online.fambrella.wear.ui.theme.Title
import online.fambrella.wear.ui.theme.type

/** One person: how they are, and the three things the wearer can do about it. */
@Composable
fun PersonPage(member: Member, state: WatchState, now: Long, on: (Event) -> Unit) {
    val res = LocalResources.current
    val sos = member.state == MemberState.SOS
    val paused = member.state == MemberState.PAUSED
    val emergency = state.family?.sos.orEmpty().find { it.memberId == member.memberId }
    // Neither a call nor a question may reach somebody who called for help in secret.
    val secret = member.memberId in state.hiding
    val calls = sos || secret || state.alerts.any { it.kind == AlertKind.SOS && it.memberId == member.memberId }
    val trouble = res.trouble(member)
    // Whoever calls for help is not asked how they are, and whoever has switched everything off does not hear it.
    val askable = !calls && !paused
    val number = member.phone?.takeUnless { secret }
    // The wearer may be in two families, and the phone may be showing the other one.
    val family = state.family?.familyId?.let { "?family=$it" }.orEmpty()
    val link = (if (emergency != null) "fambrella://sos/${emergency.sosId}" else "fambrella://member/${member.memberId}") + family
    val face = @Composable {
        Face(
            member.memberId, member.name, member.colorIndex, 44.dp, dimmed = paused, ring = if (sos) Ink.sos else null,
            badge = if (paused) sign(member.state) else null, badgeColor = signColor(member.state),
        )
    }
    Page {
        text("who", picture = face) {
            // A long name takes the whole line, and the battery goes below it.
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                Title(member.name)
                Charge(member, sign = true)
            }
            if (trouble != null) Sign(sign(member.state)!!, trouble, if (sos) Ink.sosText else Ink.warn)
            if (secret) Title(stringResource(R.string.alert_silent_title), Modifier.padding(vertical = 2.dp), type.label)
            res.whereabouts(member, state.knownUntil(now))?.let { Body(it, style = type.caption) }
        }
        if (askable) {
            item("ask") { modifier, transformation ->
                val sending = state.isBusy { it == Ask.HowAreYou(member.memberId) }
                Pill(
                    stringResource(R.string.how_are_you), { on(Event.AskHowAreYou(member.memberId)) }, modifier, transformation, Look.main,
                    lead = if (sending) ({ BusyUmbrella(Modifier.size(22.dp), Ink.onLight) }) else null,
                )
            }
        }
        if (number != null) {
            item("call") { modifier, transformation ->
                Pill(
                    stringResource(R.string.call_from_phone), { on(Event.Open("tel:$number")) }, modifier, transformation,
                    if (askable) Look.quiet else Look.main, R.drawable.ic_phone,
                )
            }
        }
        item("open") { modifier, transformation ->
            Pill(
                stringResource(R.string.open_on_phone), { on(Event.Open(link)) }, modifier, transformation,
                if (askable || number != null) Look.quiet else Look.main, R.drawable.ic_device,
            )
        }
    }
}
