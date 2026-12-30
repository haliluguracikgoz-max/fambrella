package online.fambrella.core.internal.notify

import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Android lets an app make one sound a second and swallows every other, even that of an alarm. A message uses this
 * second up also when Android mutes it for another reason, as it does with most of them after a restart. And after a
 * night without internet everything arrives at once: a chat message would silence the siren behind it. So an alarm
 * goes first, then a question, then the rest.
 */
internal class SoundGate(private val elapsed: () -> Long) {
    private val alarms = MutableStateFlow(0)
    private val questions = MutableStateFlow(0)

    @Volatile
    private var messageAt = Long.MIN_VALUE / 2

    /** Rings, and everything else waits until that is through. */
    suspend fun <T> alarm(ring: suspend () -> T): T = ahead(alarms, ring)

    /** Shows a question or a reminder as soon as it can be heard. */
    suspend fun <T> question(show: suspend () -> T): T = ahead(questions) {
        none(alarms)
        delay(messageAt + SECOND_MS - elapsed())
        show()
    }

    /** Shows a message as soon as it takes nobody's place. */
    suspend fun <T> message(show: suspend () -> T): T {
        none(alarms)
        none(questions)
        messageAt = elapsed()
        return show()
    }

    private suspend fun <T> ahead(waiting: MutableStateFlow<Int>, block: suspend () -> T): T {
        waiting.update { it + 1 }
        try {
            return block()
        } finally {
            waiting.update { it - 1 }
        }
    }

    /** Whatever goes wrong with those ahead, nothing stays hidden because of it. */
    private suspend fun none(ahead: MutableStateFlow<Int>) {
        withTimeoutOrNull(PATIENCE_MS) { ahead.first { it == 0 } }
    }

    companion object {
        /** A little more than Android's own second, because it gets to some notifications later than to others. */
        const val SECOND_MS = 1_200L
        const val PATIENCE_MS = 5_000L
    }
}
