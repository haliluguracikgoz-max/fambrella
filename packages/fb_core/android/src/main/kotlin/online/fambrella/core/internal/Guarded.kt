package online.fambrella.core.internal

import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

/**
 * Runs [block]. Whatever goes wrong in it costs this one thing only: it is reported to [failed] and the result is
 * null. That includes a time limit inside of [block], which looks like a cancellation but is none of ours; only when
 * the caller itself was cancelled does this end with an exception.
 */
internal suspend inline fun <T> guarded(failed: (Throwable) -> Unit, block: () -> T): T? = try {
    block()
} catch (e: Throwable) {
    currentCoroutineContext().ensureActive()
    failed(e)
    null
}
