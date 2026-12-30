package online.fambrella.alert.board

import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull

/**
 * It rings and the screen stays dark: the part of Android that shows notifications is just starting anew, and has
 * forgotten ours. Then it gets it once more, for as long as somebody [isWanted] who looks at it, but not for ever.
 */
internal suspend fun untilLit(isLit: () -> Boolean, isWanted: suspend () -> Boolean, again: suspend () -> Unit) {
    repeat(TIMES) {
        val lit = withTimeoutOrNull(WAIT_MS) { while (!isLit()) delay(LOOK_MS) } != null
        if (lit || !isWanted()) return
        again()
    }
}

private const val TIMES = 5
private const val WAIT_MS = 5000L
private const val LOOK_MS = 200L
