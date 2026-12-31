package online.fambrella.wear.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import kotlinx.coroutines.delay
import online.fambrella.wear.R
import online.fambrella.wear.ui.theme.EdgeRing
import online.fambrella.wear.ui.theme.Ink
import online.fambrella.wear.ui.theme.Title
import online.fambrella.wear.ui.theme.type

/** How long an SOS button has to be held. */
const val HOLD_MS = 2_000L

/** Every half second the wrist feels a step. */
private const val STEP_MS = 500L

/** A finger that stays this long wants to hold; one that moves on earlier wants to scroll. */
private const val REST_MS = 150L

/** Between a finger on the SOS button and the call for help. One for the whole screen, because the ring is. */
@Stable
class Hold(private val step: (Int) -> Unit) {
    /** What happens when the ring is closed. Set while a finger is down. */
    private var fire: (() -> Unit)? by mutableStateOf(null)

    var progress by mutableFloatStateOf(0f)
        private set

    /** The finger was lifted too early: the wearer is told that nothing went out. */
    var tooShort by mutableStateOf(false)
        private set

    val running: Boolean get() = fire != null

    fun press(onClosed: () -> Unit) {
        tooShort = false
        fire = onClosed
    }

    /** Returns false when it was only a tap. */
    fun release(): Boolean {
        if (!running) return true
        val held = progress * HOLD_MS >= STEP_MS
        reset()
        tooShort = held
        return held
    }

    /** Something has taken the finger off the button: a palm, a call, another window. To the wearer it is the same. */
    fun cancel() {
        release()
    }

    private fun reset() {
        fire = null
        progress = 0f
    }

    fun read() {
        tooShort = false
    }

    /** Follows the clock of the display, so that the ring and the steps on the wrist keep the same time. */
    internal suspend fun run() {
        val start = withFrameMillis { it } - REST_MS
        var felt = 0
        while (running) {
            val held = withFrameMillis { it } - start
            progress = (held / HOLD_MS.toFloat()).coerceAtMost(1f)
            if (progress >= 1f) {
                val closed = fire
                reset()
                closed?.invoke()
                return
            }
            val now = (held / STEP_MS).toInt()
            if (now > felt) step(now)
            felt = now
        }
    }
}

/** Holding calls for help, a tap opens the page that explains it. A screen reader offers both as actions. */
@Composable
fun Modifier.holdForSos(hold: Hold, onClosed: () -> Unit, onTap: () -> Unit): Modifier {
    val view = LocalView.current
    val open = stringResource(R.string.spoken_open_sos)
    val send = stringResource(R.string.spoken_send_sos)
    return this
        .pointerInput(hold, onClosed, onTap) {
            holdGesture(
                press = {
                    // From here on the finger means the button: the page must not slide away under it.
                    view.parent?.requestDisallowInterceptTouchEvent(true)
                    hold.press(onClosed)
                },
                release = { if (!hold.release()) onTap() },
                cancel = hold::cancel,
                tap = onTap,
            )
        }
        .semantics(mergeDescendants = true) {
            onClick(open) { onTap(); true }
            onLongClick(send) { onClosed(); true }
        }
}

private suspend fun PointerInputScope.holdGesture(press: () -> Unit, release: () -> Unit, cancel: () -> Unit, tap: () -> Unit) =
    awaitEachGesture {
        val down = awaitFirstDown()
        var travelled = 0f
        var lifted = false
        val rested = withTimeoutOrNull(REST_MS) {
            while (travelled <= viewConfiguration.touchSlop && !lifted) {
                val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id }
                if (change == null || change.isConsumed) return@withTimeoutOrNull
                travelled += change.positionChange().getDistance()
                lifted = !change.pressed
            }
        } == null
        if (!rested) {
            if (lifted) tap()
            return@awaitEachGesture
        }
        press()
        while (true) {
            // First in line, before the list can take the movement for scrolling.
            val event = awaitPointerEvent(PointerEventPass.Initial)
            val change = event.changes.firstOrNull { it.id == down.id }
            when {
                change == null || change.isConsumed -> return@awaitEachGesture cancel()
                !change.pressed -> {
                    change.consume()
                    return@awaitEachGesture release()
                }
                else -> change.consume()
            }
        }
    }

/** The closing ring over everything, and the plain word after a hold that was too short. */
@Composable
fun HoldOverlay(hold: Hold) {
    LaunchedEffect(hold.running) { if (hold.running) hold.run() }
    LifecycleEventEffect(Lifecycle.Event.ON_PAUSE) { hold.cancel() }
    AnimatedVisibility(hold.running, enter = fadeIn(tween(120)), exit = fadeOut(tween(200))) {
        HoldPage { hold.progress }
    }
    LaunchedEffect(hold.tooShort) {
        if (hold.tooShort) {
            delay(3_000)
            hold.read()
        }
    }
    AnimatedVisibility(hold.tooShort, enter = fadeIn(tween(120)), exit = fadeOut(tween(200))) {
        Word(stringResource(R.string.sos_released), onRead = hold::read)
    }
}

/** The words stand in the upper half: the lower one is under the finger. */
@Composable
fun HoldPage(progress: () -> Float) {
    val height = LocalConfiguration.current.screenHeightDp
    Box(Modifier.fillMaxSize().background(Ink.ground).clearAndSetSemantics {}) {
        EdgeRing(Ink.sos, 10.dp, track = Ink.sosSoft, length = progress)
        Column(
            Modifier.fillMaxWidth().padding(top = (height * 0.17f).dp, start = 24.dp, end = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Title(stringResource(R.string.sos), style = type.display, color = Ink.sos)
            Title(stringResource(R.string.sos_holding), style = type.heading)
        }
    }
}
