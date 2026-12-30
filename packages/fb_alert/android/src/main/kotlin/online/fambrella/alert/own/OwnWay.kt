package online.fambrella.alert.own

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import online.fambrella.core.OwnSos
import online.fambrella.core.SosKind

/**
 * The way to the person's own SOS, which nothing may cover. Whoever needs help themselves in the moment in which
 * somebody else calls has to get to the button, whatever sounds and whatever arrives. Until then the alert of the other
 * one lies in the notifications and is quieter. Afterwards it is back, if nobody has answered it.
 */
internal class OwnWay(
    private val scope: CoroutineScope,
    private val sos: StateFlow<OwnSos?>,
    private val appVisible: StateFlow<Boolean>,
) {
    enum class State {
        /** Alerts may open their card. */
        Free,

        /** The own SOS runs, or the person is calling somebody from its page: no card, but it may come down from above. */
        Taken,

        /** The page with the button is in front: nothing of somebody else shows itself. */
        InFront,
    }

    private val pages = MutableStateFlow(emptySet<Any>())
    private val inApp = MutableStateFlow(false)
    private val calling = MutableStateFlow(false)
    private var call: Job? = null

    val now: State get() = of(pages.value, inApp.value, appVisible.value, calling.value, sos.value)

    val states: Flow<State> = combine(pages, inApp, appVisible, calling, sos, ::of).distinctUntilChanged()

    /** Our own [page] opens. It says so before Android shows it, because the app counts as visible from then on. */
    @Synchronized fun enter(page: Any) {
        call?.cancel()
        calling.value = false
        pages.update { it + page }
    }

    /** It is left. [toCall]: for the dialler or the SMS app, and there no card may open above them either. */
    @Synchronized fun leave(page: Any, toCall: Boolean = false) {
        if (page !in pages.value) return
        if (toCall) {
            calling.value = true
            call?.cancel()
            call = scope.launch {
                delay(CALL_MS)
                calling.value = false
            }
        }
        pages.update { it - page }
    }

    /** The app shows its own page with the button, or has left it. */
    fun showsInApp(on: Boolean) {
        inApp.value = on
    }

    private fun of(pages: Set<Any>, inApp: Boolean, appVisible: Boolean, calling: Boolean, sos: OwnSos?): State = when {
        pages.isNotEmpty() || inApp && appVisible -> State.InFront
        calling || sos != null && sos.kind != SosKind.Silent -> State.Taken
        else -> State.Free
    }

    companion object {
        /** So long it takes at most to enter a number and to be put through. */
        const val CALL_MS = 120_000L
    }
}
