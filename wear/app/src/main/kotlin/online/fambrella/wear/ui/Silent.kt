package online.fambrella.wear.ui

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material3.SurfaceTransformation
import online.fambrella.wear.R
import online.fambrella.wear.ui.theme.Pill

/** Hands shake when it matters. This much movement still counts as resting. */
private val SLACK = 48.dp

/**
 * Two fingers resting on the glass for two seconds, anywhere in the app, send a silent SOS. No look is needed, and
 * nothing shows, sounds or is felt. From the second finger on, nothing below takes part in the touch.
 */
fun Modifier.silentSos(send: () -> Unit): Modifier = pointerInput(send) {
    awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        var event = awaitPointerEvent(PointerEventPass.Initial)
        while (event.changes.count { it.pressed } == 1) event = awaitPointerEvent(PointerEventPass.Initial)
        val places = event.changes.filter { it.pressed }.associate { it.id to it.position }
        if (places.isEmpty()) return@awaitEachGesture
        event.changes.forEach { it.consume() }
        val rested = withTimeoutOrNull(HOLD_MS) {
            while (true) {
                val next = awaitPointerEvent(PointerEventPass.Initial).changes
                next.forEach { it.consume() }
                val resting = places.all { (id, place) ->
                    next.any { it.id == id && it.pressed && (it.position - place).getDistance() < SLACK.toPx() }
                }
                if (!resting) return@withTimeoutOrNull
            }
        } == null
        if (rested) send()
        while (event.changes.any { it.pressed }) {
            event = awaitPointerEvent(PointerEventPass.Initial)
            event.changes.forEach { it.consume() }
        }
    }
}

/** The same for one finger, on the page that explains it. A short touch does nothing, and nothing says so. */
@Composable
fun SilentButton(send: () -> Unit, modifier: Modifier, transformation: SurfaceTransformation) {
    val label = stringResource(R.string.sos_silent)
    val held = Modifier.pointerInput(send) {
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            val rested = withTimeoutOrNull(HOLD_MS) {
                while (true) {
                    val change = awaitPointerEvent(PointerEventPass.Final).changes.firstOrNull { it.id == down.id }
                    val away = change == null || !change.pressed || (change.position - down.position).getDistance() > SLACK.toPx()
                    if (away) return@withTimeoutOrNull
                }
            } == null
            if (rested) send()
        }
    }
    Pill(
        label, {}, modifier.then(held).semantics { onLongClick(label) { send(); true } }, transformation,
        icon = R.drawable.ic_silent,
        below = stringResource(R.string.sos_hint),
    )
}
