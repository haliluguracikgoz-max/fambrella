package online.fambrella.wear

import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.wear.core.Effect
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.Feel
import online.fambrella.wear.core.Reducer
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.phone.PhoneLink

/**
 * Holds the one state of the watch, feeds events to the rules and carries out what follows.
 * Lives as long as the process, on the main thread only.
 */
class WatchCore(
    first: WatchState,
    private val scope: CoroutineScope,
    private val link: () -> PhoneLink,
    private val feel: (Feel) -> Unit,
    /** The state has changed: save it and show it wherever it is shown outside the app. */
    private val changed: (before: WatchState, after: WatchState) -> Unit,
    private val clock: () -> Long = System::currentTimeMillis,
    newId: () -> String = { UUID.randomUUID().toString() },
) {
    private val reducer = Reducer(newId)
    private val current = MutableStateFlow(first)
    val state: StateFlow<WatchState> = current

    private val sending = mutableSetOf<Job>()
    private var alarm: Job? = null

    fun on(event: Event) {
        val before = current.value
        val (after, effects) = reducer.step(before, event, clock())
        if (after != before) {
            current.value = after
            changed(before, after)
        }
        effects.forEach(::carryOut)
        setAlarm()
    }

    private fun carryOut(effect: Effect) {
        when (effect) {
            is Effect.Buzz -> feel(effect.feel)
            is Effect.Send -> {
                val job = scope.launch { on(Event.Sent(effect.requestId, link().send(effect.path, effect.json))) }
                sending += job
                job.invokeOnCompletion { sending -= job }
            }
        }
    }

    /** Waits until everything that is being sent has left, but not for ever. */
    suspend fun settle() {
        withTimeoutOrNull(5_000) { sending.toList().joinAll() }
    }

    private fun setAlarm() {
        alarm?.cancel()
        val wake = Reducer.nextWake(current.value) ?: return
        alarm = scope.launch {
            delay((wake - clock()).coerceAtLeast(0))
            on(Event.Tick)
        }
    }
}
