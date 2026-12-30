package online.fambrella.alert.board

import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull

/**
 * It rings and nobody can see why: the part of Android that shows notifications is just starting anew, and has forgotten
 * ours. Then it gets it once more, for as long as somebody [isWanted] who looks at it, but not for ever.
 */
internal suspend fun untilSeen(isSeen: () -> Boolean, isWanted: suspend () -> Boolean, again: suspend () -> Unit) {
    repeat(TIMES) {
        val seen = withTimeoutOrNull(WAIT_MS) { while (!isSeen()) delay(LOOK_MS) } != null
        if (seen || !isWanted()) return
        again()
    }
}

/**
 * Whether the person can see an alert. On a locked phone the lit screen says nothing, because Android also lights it when
 * that part of it has died: only the card counts, where Android lets us open one. Whoever uses the phone gets the alert
 * from above.
 */
internal fun canBeSeen(isCardOpen: Boolean, isLit: Boolean, isLocked: Boolean, mayFill: Boolean): Boolean =
    isCardOpen || isLit && !(isLocked && mayFill)

private const val TIMES = 5
private const val WAIT_MS = 5000L
private const val LOOK_MS = 200L
