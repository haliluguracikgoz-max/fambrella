package online.fambrella.core.internal

import android.content.Context
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import online.fambrella.core.DeviceConfig
import online.fambrella.core.DeviceStorage
import online.fambrella.core.HttpResult
import online.fambrella.core.LiveRequest
import online.fambrella.core.internal.account.ConfigKeeper
import online.fambrella.core.parseJsonObject

@OptIn(ExperimentalCoroutinesApi::class)
class ConfigKeeperTest {
    /** Files that outlive the process. */
    private class Files : DeviceStorage {
        val files = HashMap<String, ByteArray>()
        override suspend fun read(name: String) = files[name]
        override suspend fun write(name: String, bytes: ByteArray) {
            files[name] = bytes
        }

        override suspend fun delete(name: String) {
            files -= name
        }

        override suspend fun seal(bytes: ByteArray) = bytes
        override suspend fun open(sealed: ByteArray) = sealed
        override val context: Context get() = error("not here")
    }

    private val files = Files()
    private var answer: HttpResult = HttpResult.Unreachable("x")
    private var asked = 0
    private val taken = mutableListOf<Long>()
    private val gone = mutableListOf<String>()

    private fun TestScope.now(): Instant = Instant.ofEpochMilli(START + currentTime)

    private fun TestScope.keeper() = ConfigKeeper(
        files, backgroundScope, { now() },
        {
            asked++
            answer
        },
        object : ConfigKeeper.Host {
            override suspend fun onNew(config: DeviceConfig, left: Set<String>) {
                taken += config.version
                gone += left
            }

            override fun note(event: String, detail: String) = Unit
        },
    )

    private fun version(n: Long, more: String = "") = HttpResult.Ok(200, parseJsonObject("""{"version":$n$more}"""))

    @Test
    fun `fetches only what it does not have, and keeps it for the next start`() = runTest {
        val keeper = keeper()
        answer = version(5)
        keeper.hint(5)
        runCurrent()
        keeper.hint(5)
        keeper.hint(null)
        runCurrent()
        assertEquals(1, asked)
        assertEquals(listOf(5L), taken)
        assertEquals(5, keeper().apply { load() }.config.value?.version)
    }

    @Test
    fun `goes on asking for a while when the server cannot be reached, and again at the next occasion`() = runTest {
        val keeper = keeper()
        keeper.hint(5)
        advanceTimeBy(600_000)
        assertEquals(4, asked)
        answer = version(5)
        keeper.catchUp()
        runCurrent()
        assertEquals(5, keeper.config.value?.version)
        keeper.catchUp()
        runCurrent()
        assertEquals(5, asked)
    }

    @Test
    fun `looks again without an announcement, once a minute at most`() = runTest {
        val keeper = keeper()
        answer = version(5)
        repeat(3) { keeper.renew() }
        runCurrent()
        assertEquals(1, asked)
        advanceTimeBy(61_000)
        keeper.renew()
        runCurrent()
        assertEquals(2, asked)
    }

    @Test
    fun `an answer that is no configuration changes nothing`() = runTest {
        val keeper = keeper()
        answer = version(5)
        assertNotNull(keeper.fetch())
        for (bad in listOf(HttpResult.Ok(200, null), HttpResult.Ok(200, parseJsonObject("""{"html":1}""")), HttpResult.Refused(500, null, null))) {
            answer = bad
            assertNull(keeper.fetch())
            assertEquals(5, keeper.config.value?.version)
        }
    }

    @Test
    fun `the request for frequent positions ends by itself`() = runTest {
        val keeper = keeper()
        val request = LiveRequest(now().plusSeconds(90), 10)
        keeper.setLive(request)
        advanceTimeBy(89_000)
        assertEquals(request, keeper.live.value)
        advanceTimeBy(2_000)
        assertNull(keeper.live.value)
        keeper.setLive(LiveRequest(now().minusSeconds(1), 10))
        assertNull(keeper.live.value)
    }

    @Test
    fun `sign-out in the middle of an SOS leaves nobody else`() = runTest {
        val keeper = keeper()
        answer = version(
            5,
            ""","owner":{"userId":"u","displayName":"Elif","families":[{"familyId":"f","familyName":"Aile"}]},"tracking":{"enabled":true},
            "geofences":[{"id":"p","lat":1,"lng":1,"radiusM":100}],"sos":{"smsRecipients":[{"name":"Can","phone":"+90 555 000 00 03"}]},
            "healthCard":{"bloodType":"A"},"reminders":[{"id":"r"}],"summary":{"members":[]}""",
        )
        keeper.fetch()
        keeper.forgetFamily()
        val left = keeper().apply { load() }.config.value!!.raw
        assertEquals(setOf("version", "owner", "tracking", "sos"), left.keys)
        assertEquals("""{"userId":"u","displayName":"Elif"}""", left["owner"].toString())
        // The next word of the server brings its own version.
        answer = version(5)
        keeper.hint(5)
        runCurrent()
        assertEquals(setOf("version"), keeper.config.value!!.raw.keys)
    }

    @Test
    fun `sign-out leaves nothing`() = runTest {
        val keeper = keeper()
        answer = version(5, ""","tracking":{"live":{"until":"2100-01-01T00:00:00Z","intervalSec":10}}""")
        keeper.fetch()
        assertNotNull(keeper.live.value)
        keeper.clear()
        assertNull(keeper.config.value)
        assertNull(keeper.live.value)
        assertEquals(emptyMap(), files.files)
    }

    private companion object {
        const val START = 1_800_000_000_000L
    }

    @Test
    fun `says which families the person no longer belongs to, also after a restart`() = runTest {
        fun of(n: Long, vararg ids: String) = version(n, ""","owner":{"families":[${ids.joinToString { """{"familyId":"$it"}""" }}]}""")
        answer = of(1, "f-1", "f-2")
        keeper().fetch()
        assertEquals(emptyList(), gone)
        val again = keeper().also { it.load() }
        answer = of(2, "f-2")
        again.fetch()
        assertEquals(listOf("f-1"), gone)
        answer = of(3)
        again.fetch()
        assertEquals(listOf("f-1", "f-2"), gone)
        again.fetch()
        assertEquals(2, gone.size)
    }
}
