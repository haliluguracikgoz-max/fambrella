package online.fambrella.core.internal.net

import java.io.IOException
import java.time.Duration
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.json.JsonElement
import online.fambrella.core.DeviceSession
import online.fambrella.core.FbJson
import online.fambrella.core.HttpResult
import online.fambrella.core.long
import online.fambrella.core.obj
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

/** Calls to our server over HTTP. Never throws, never blocks. */
internal class Http(private val session: () -> DeviceSession?) {
    /** Shared by everything that talks to the network, so that connections and threads are shared too. */
    val client: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(10, TimeUnit.SECONDS)
            .writeTimeout(10, TimeUnit.SECONDS)
            .callTimeout(10, TimeUnit.SECONDS)
            .build()
    }

    /** Sends one call. [body] null means GET. */
    suspend fun call(path: String, body: JsonElement?): HttpResult {
        val session = session() ?: return HttpResult.Unreachable("signed out")
        val url = url(session, path) ?: return HttpResult.Unreachable("bad address")
        val request = Request.Builder().url(url)
            .header("Authorization", "Device ${session.deviceToken}")
            .header("Accept-Language", session.lang)
        if (body != null) request.post(body.toString().toRequestBody(json))
        return await(client.newCall(request.build()))
    }

    /** Forgets open connections: after a change of network they lead nowhere. */
    fun dropConnections() {
        client.connectionPool.evictAll()
    }

    private suspend fun await(call: Call): HttpResult = suspendCancellableCoroutine { waiting ->
        waiting.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                if (waiting.isActive) waiting.resume(HttpResult.Unreachable(e.javaClass.simpleName))
            }

            override fun onResponse(call: Call, response: Response) {
                val result = try {
                    response.use(::read)
                } catch (e: IOException) {
                    HttpResult.Unreachable(e.javaClass.simpleName)
                } catch (e: RuntimeException) {
                    HttpResult.Unreachable(e.javaClass.simpleName)
                }
                if (waiting.isActive) waiting.resume(result)
            }
        })
    }

    private fun read(response: Response): HttpResult {
        val source = response.body.source()
        if (source.request(MAX_ANSWER + 1)) return HttpResult.Unreachable("answer too big")
        val text = source.buffer.readUtf8()
        val retryAfter = response.header("Retry-After")?.toLongOrNull()
        return answer(response.code, text.takeIf(String::isNotBlank)?.let(::parse), retryAfter)
    }

    companion object {
        private const val MAX_ANSWER = 4L * 1024 * 1024
        private val json = "application/json; charset=utf-8".toMediaType()

        /** The address of a device call, or null when the configured server address is nonsense. */
        fun url(session: DeviceSession, path: String): HttpUrl? = "${session.apiBase.trimEnd('/')}/v1$path".toHttpUrlOrNull()

        private fun parse(text: String): JsonElement? = runCatching { FbJson.parseToJsonElement(text) }.getOrNull()

        /** Turns status and body into a result, no matter over which way they came. */
        fun answer(status: Int, body: JsonElement?, retryAfterSec: Long? = null): HttpResult {
            if (status in 200..299) return HttpResult.Ok(status, body)
            val error = (body as? kotlinx.serialization.json.JsonObject)?.obj("error")
            val wait = error?.obj("details")?.long("retryAfterSec") ?: retryAfterSec
            return HttpResult.Refused(
                code = status,
                error = error?.text("code"),
                message = error?.text("message"),
                retryAfter = wait?.takeIf { it > 0 }?.let { Duration.ofSeconds(it.coerceAtMost(3600)) },
            )
        }

        /** For tests. */
        fun answer(status: Int, body: String): HttpResult = answer(status, parseJsonObject(body))
    }
}
