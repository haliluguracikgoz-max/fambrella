package online.fambrella.core.internal

import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withContext

/**
 * One thing after the other, and what is urgent overtakes everything that waits. Android takes its time with every call
 * about notifications and the disk with everything it writes, on a slow phone half a second, and after a night without
 * internet there are a hundred of them. Whoever waits here holds no thread meanwhile, so nothing else has to wait with
 * them. The work runs in [place].
 */
internal class Lane(private val place: CoroutineContext) {
    private var isBusy = false
    private val urgent = ArrayDeque<CompletableDeferred<Unit>>()
    private val rest = ArrayDeque<CompletableDeferred<Unit>>()

    /** Does this when it is its turn, and with [first] before all others that wait. */
    suspend fun <T> run(first: Boolean, work: () -> T): T {
        val turn = CompletableDeferred<Unit>()
        synchronized(this) {
            if (isBusy) (if (first) urgent else rest).addLast(turn) else turn.complete(Unit)
            isBusy = true
        }
        try {
            turn.await()
            return withContext(place) { work() }
        } finally {
            // Whoever gives up while waiting has no turn to hand on.
            if (synchronized(this) { !urgent.remove(turn) && !rest.remove(turn) }) next()
        }
    }

    private fun next() {
        val turn = synchronized(this) {
            (urgent.removeFirstOrNull() ?: rest.removeFirstOrNull()).also { isBusy = it != null }
        }
        turn?.complete(Unit)
    }
}
