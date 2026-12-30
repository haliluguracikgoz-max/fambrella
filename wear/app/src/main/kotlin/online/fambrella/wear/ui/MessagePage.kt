package online.fambrella.wear.ui

import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material3.Icon
import online.fambrella.watchlink.SosKind
import online.fambrella.wear.R
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.Phone
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.ui.theme.Body
import online.fambrella.wear.ui.theme.BusyUmbrella
import online.fambrella.wear.ui.theme.Ink
import online.fambrella.wear.ui.theme.Look
import online.fambrella.wear.ui.theme.Page
import online.fambrella.wear.ui.theme.Pill
import online.fambrella.wear.ui.theme.Title
import online.fambrella.wear.ui.theme.Umbrella

/** What stands in place of the family while there is none to show, and the one thing to do about it. */
@Composable
fun NoFamilyPage(
    state: WatchState,
    /** The phone has been given time to answer. */
    waited: Boolean,
    hold: Hold,
    on: (Event) -> Unit,
    openSos: () -> Unit,
    openAppOnPhone: () -> Unit,
    retry: () -> Unit,
) = when {
    state.signedOut -> Message(
        stringResource(R.string.signed_out_title), stringResource(R.string.signed_out_body),
        stringResource(R.string.open_on_phone), { on(Event.Open("fambrella://home")) },
    )
    state.phone == Phone.NO_APP -> Message(
        stringResource(R.string.no_app_title), stringResource(R.string.no_app_body),
        stringResource(R.string.no_app_button), openAppOnPhone,
    )
    state.phone != Phone.AWAY && !waited -> Waiting()
    // The phone may have a family although it has not said so yet. An SOS is kept until it is there to take it.
    else -> Page {
        val away = state.phone == Phone.AWAY
        text("message", room - BUTTON, { Icon(painterResource(R.drawable.ic_device_off), null, Modifier.size(26.dp), tint = Ink.warn) }) {
            Title(stringResource(if (away) R.string.phone_away else R.string.no_data_title))
            Body(stringResource(if (away) R.string.phone_away_body else R.string.no_data_body), Modifier.padding(top = 2.dp))
        }
        item("retry") { modifier, transformation ->
            Pill(
                stringResource(R.string.retry), retry, modifier, transformation, Look.main,
                R.drawable.ic_retry,
            )
        }
        item("sos") { modifier, transformation ->
            SosButton(state, hold, openSos, { on(Event.StartSos(SosKind.SOS)) }, modifier, transformation)
        }
    }
}

@Composable
private fun Waiting() = Page {
    text("waiting", picture = { BusyUmbrella(Modifier.size(48.dp)) }) {
        Body(stringResource(R.string.loading), Modifier.padding(top = 6.dp))
    }
}

/** Asked once, when the family is there: without notifications no alert can come through. */
@Composable
fun AllowPage(allow: () -> Unit) =
    Message(stringResource(R.string.allow_title), stringResource(R.string.allow_body), stringResource(R.string.allow_button), allow)

@Composable
private fun Message(title: String, body: String, button: String, onClick: () -> Unit) = Page {
    text("message", room - BUTTON, { Umbrella(Modifier.size(28.dp)) }) {
        Title(title)
        Body(body, Modifier.padding(top = 2.dp))
    }
    item("do") { modifier, transformation -> Pill(button, onClick, modifier, transformation, Look.main) }
}

/** What the first button takes of the height in sight. The words get the rest, so that it can be seen at once. */
private val BUTTON = 34.dp
