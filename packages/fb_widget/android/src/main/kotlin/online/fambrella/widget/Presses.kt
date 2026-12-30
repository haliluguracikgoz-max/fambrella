package online.fambrella.widget

import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.core.Delivery
import online.fambrella.core.text

/** The answer to a question. Without a [token] for it, "I'm OK" is sent to everybody, which answers it too. */
internal data class Answer(val checkinId: String, val token: String?, val help: Boolean)

/** The last press on a button of a widget, and what has become of it [since] then. */
internal data class Press(val state: State, val since: Instant, val message: String? = null) {
    enum class State { Sending, Sent, Waiting, Failed }

    companion object {
        /** How long "Gönderildi" stays, and how long a failure does: whoever has put the phone away finds out later. */
        val GLANCE: Duration = Duration.ofSeconds(4)
        val NOTICE: Duration = Duration.ofHours(1)
    }
}

/**
 * Sends what is pressed on the widgets and remembers what became of it. The picture has to say it, because a widget
 * can show neither a message nor a page.
 */
internal class Presses(
    private val scope: CoroutineScope,
    private val now: () -> Instant,
    /** Sends an answer, or "I'm OK" without one, and returns when it is over, however long that takes. */
    private val send: suspend (Answer?) -> Delivery,
) {
    private val _last = MutableStateFlow<Press?>(null)
    private val _answered = MutableStateFlow<Set<String>>(emptySet())
    private var waiting: Job? = null

    val last: StateFlow<Press?> = _last.asStateFlow()

    /** Questions that were answered here, while the summary still shows them. */
    val answered: StateFlow<Set<String>> = _answered.asStateFlow()

    /** Returns as soon as there is something to say: it has arrived, or it waits for a connection. */
    suspend fun press(answer: Answer?) {
        val mine = Press(Press.State.Sending, now())
        synchronized(this) {
            // The second tap of a trembling hand.
            if (_last.value?.state == Press.State.Sending) return
            waiting?.cancel()
            _last.value = mine
        }
        val end = scope.async { send(answer) }
        val soon = withTimeoutOrNull(PATIENCE.toMillis()) { end.await() }
        if (soon != null) return over(answer, soon)
        _last.value = mine.copy(state = Press.State.Waiting)
        waiting = scope.launch { over(answer, end.await()) }
    }

    /** An "I'm OK" from before a restart is still on its way. [end] returns when it is over. */
    fun resume(end: suspend () -> Delivery) = synchronized(this) {
        if (_last.value != null) return
        _last.value = Press(Press.State.Waiting, now())
        waiting = scope.launch { over(null, end()) }
    }

    /** Somebody else signs in here next. */
    fun forget() = synchronized(this) {
        waiting?.cancel()
        _last.value = null
        _answered.value = emptySet()
    }

    private fun over(answer: Answer?, delivery: Delivery) {
        if (answer != null && delivery is Delivery.Delivered) _answered.value += answer.checkinId
        _last.value = when (delivery) {
            is Delivery.Delivered -> Press(Press.State.Sent, now(), delivery.json?.text("message"))
            is Delivery.Refused -> Press(Press.State.Failed, now(), delivery.message)
            Delivery.Expired -> Press(Press.State.Failed, now())
            // "I need help" that did not get through has become an SOS, and the widgets show that one.
            Delivery.Waiting -> null
        }
    }

    private companion object {
        /** Longer than an answer usually takes. After that the picture says that it waits. */
        val PATIENCE: Duration = Duration.ofMillis(4_500)
    }
}
