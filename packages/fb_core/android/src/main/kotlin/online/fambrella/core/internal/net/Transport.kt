package online.fambrella.core.internal.net

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonElement
import online.fambrella.core.DeviceHttp
import online.fambrella.core.HttpResult

/** One way to the server. */
internal fun interface Way {
    /** Sends a call and waits for the answer. Null when this way is not open. [body] null means GET. */
    suspend fun call(path: String, body: JsonElement?): HttpResult?
}

/**
 * [DeviceHttp] over the best way: the permanent connection when it stands, because the radio is awake for it anyway,
 * otherwise HTTP. Something urgent does not wait for a connection that may be dead: after a moment both ways are
 * used, and the first answer counts.
 */
internal class Transport(
    private val link: Way,
    private val http: Way,
    /** Whoever is signed in. An answer that comes after somebody else has signed in is not looked at. */
    private val session: () -> Any?,
    private val onAnswer: (path: String, result: HttpResult) -> Unit,
) : DeviceHttp {
    override suspend fun get(path: String): HttpResult = call(path, null)

    override suspend fun post(path: String, body: JsonElement): HttpResult = call(path, body)

    /** Sends a call. */
    suspend fun call(path: String, body: JsonElement?, urgent: Boolean = false): HttpResult {
        val asked = session()
        val result = if (urgent) both(path, body) else oneByOne(path, body)
        if (asked == session()) onAnswer(path, result)
        return result
    }

    private suspend fun oneByOne(path: String, body: JsonElement?): HttpResult =
        link.call(path, body)?.takeIf { it !is HttpResult.Unreachable } ?: overHttp(path, body)

    private suspend fun both(path: String, body: JsonElement?): HttpResult = coroutineScope {
        val answer = CompletableDeferred<HttpResult>()
        val overLink = launch {
            link.call(path, body)?.takeIf { it !is HttpResult.Unreachable }?.let(answer::complete)
        }
        // Goes on at once when the link has no answer to give.
        val early = withTimeoutOrNull(PATIENCE_MS) {
            overLink.join()
            if (answer.isCompleted) answer.await() else null
        }
        early ?: run {
            val overHttp = launch {
                val result = overHttp(path, body)
                if (result !is HttpResult.Unreachable) answer.complete(result)
                // Both have ended: then this is all there is to say.
                overLink.join()
                answer.complete(result)
            }
            answer.await().also {
                overLink.cancel()
                overHttp.cancel()
            }
        }
    }

    private suspend fun overHttp(path: String, body: JsonElement?): HttpResult =
        http.call(path, body) ?: HttpResult.Unreachable("signed out")

    private companion object {
        const val PATIENCE_MS = 2_500L
    }
}
