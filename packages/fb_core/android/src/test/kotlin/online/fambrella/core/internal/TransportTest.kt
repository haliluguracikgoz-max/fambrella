package online.fambrella.core.internal

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertTrue
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.HttpResult
import online.fambrella.core.internal.net.Transport
import online.fambrella.core.internal.net.Way

@OptIn(ExperimentalCoroutinesApi::class)
class TransportTest {
    private val ways = mutableListOf<String>()
    private val heard = mutableListOf<String>()
    private var session: Any? = "a"
    private val gone = HttpResult.Unreachable("dead")

    private fun way(name: String, answer: suspend () -> HttpResult?) = Way { _, _ ->
        ways += name
        answer()
    }

    private fun transport(link: Way, http: Way) = Transport(link, http, { session }) { path, _ -> heard += path }

    private fun ok(code: Int) = HttpResult.Ok(code, null)
    private val body = JsonObject(emptyMap())

    @Test
    fun `uses the connection when it stands, and HTTP otherwise`() = runTest {
        assertEquals(ok(201), transport(way("link") { ok(201) }, way("http") { ok(202) }).post("/a", body))
        assertEquals(ok(202), transport(way("link") { null }, way("http") { ok(202) }).post("/a", body))
        assertEquals(ok(202), transport(way("link") { gone }, way("http") { ok(202) }).get("/a"))
        assertEquals(listOf("link", "link", "http", "link", "http"), ways)
        assertEquals(listOf("/a", "/a", "/a"), heard)
    }

    @Test
    fun `something urgent does not wait for a connection that may be dead`() = runTest {
        val dead = way("link") { awaitCancellation() }
        assertEquals(ok(200), transport(dead, way("http") { ok(200) }).call("/device/sos", body, urgent = true))
        assertTrue(currentTime in 1_000..3_000, "after $currentTime ms")
    }

    @Test
    fun `the first answer counts, also when it is the slow connection's`() = runTest {
        val slow = way("link") {
            delay(4_000)
            ok(201)
        }
        val slower = way("http") {
            delay(9_000)
            ok(202)
        }
        assertEquals(ok(201), transport(slow, slower).call("/device/sos", body, urgent = true))
        assertEquals(4_000, currentTime)
    }

    @Test
    fun `no way at all is an answer too`() = runTest {
        assertIs<HttpResult.Unreachable>(transport(way("link") { null }, way("http") { gone }).call("/a", body, urgent = true))
        assertIs<HttpResult.Unreachable>(transport(way("link") { gone }, way("http") { null }).get("/a"))
    }

    @Test
    fun `an answer for somebody who has signed out is not looked at`() = runTest {
        val late = way("http") {
            session = "b"
            ok(200)
        }
        transport(way("link") { null }, late).get("/device/config")
        assertTrue(heard.isEmpty())
    }
}
