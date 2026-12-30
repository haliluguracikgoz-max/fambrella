package online.fambrella.core.internal

import android.app.Activity
import android.app.Application
import android.os.Looper
import android.os.PowerManager
import android.view.KeyEvent
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.concurrent.thread
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.ActivityKind
import online.fambrella.core.DeviceSession
import online.fambrella.core.FbPerson
import online.fambrella.core.WithoutPerson
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf

/**
 * The whole core with a server beside it: an alert opens its card above the lock screen, and nobody touches the phone.
 * If the server heard anything then, it would take "İyi misin?" for answered, and nobody would be told.
 */
@RunWith(RobolectricTestRunner::class)
class NobodyTest {
    class App : Activity()

    /** Every alert opens the same one: a question that has become critical, a siren, "Kaza mı oldu?". */
    class Card : Activity(), WithoutPerson

    private class Call(val path: String, val body: JsonObject?)

    /** Just enough of our server: it knows the configuration and writes down what it is told. */
    private class Server(private val config: String) {
        val calls = CopyOnWriteArrayList<Call>()
        private val socket = ServerSocket(0)
        val address = "http://127.0.0.1:${socket.localPort}"

        init {
            thread(isDaemon = true) {
                try {
                    while (true) serve(socket.accept())
                } catch (_: SocketException) {
                    // The test is over.
                }
            }
        }

        private fun serve(caller: Socket): Unit = caller.use {
            val from = it.getInputStream()
            fun line() = buildString {
                while (true) {
                    val c = from.read()
                    if (c < 0 || c == '\n'.code) break
                    if (c != '\r'.code) append(c.toChar())
                }
            }
            val path = line().split(' ')[1]
            val headers = generateSequence(::line).takeWhile(String::isNotEmpty).toList()
            val size = headers.firstOrNull { h -> h.startsWith("Content-Length:", ignoreCase = true) }?.substringAfter(':')?.trim()?.toInt() ?: 0
            val body = String(ByteArray(size) { from.read().toByte() })
            calls += Call(path.removePrefix("/v1"), parseJsonObject(body))
            val answer = if (path.endsWith("/device/config")) config else "{}"
            // There is no lasting connection here: whoever wants one is told so.
            val status = if (headers.any { h -> h.startsWith("Upgrade:", ignoreCase = true) }) "404 Not Found" else "200 OK"
            it.getOutputStream().write("HTTP/1.1 $status\r\nContent-Type: application/json\r\nContent-Length: ${answer.toByteArray().size}\r\nConnection: close\r\n\r\n$answer".toByteArray())
        }

        fun close() = socket.close()

        fun told(path: String) = calls.filter { it.path == path }
    }

    private val phone: Application = RuntimeEnvironment.getApplication()
    private val power = shadowOf(phone.getSystemService(PowerManager::class.java))
    private val server = Server(
        """{"version":7,"inactivity":{"enabled":true},"summary":{"question":{"checkinId":"c","fromName":"","askedAt":"2026-12-30T10:00:00Z"}}}""",
    )
    private val core = CoreImpl(phone)

    /** Lets everything run that is due, and gives the threads of the core the time for it. */
    private fun settle(ms: Long = 1500, until: () -> Boolean = { false }) {
        val end = System.nanoTime() + ms * 1_000_000
        while (System.nanoTime() < end && !until()) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(20)
        }
    }

    @BeforeTest fun signIn() {
        core.start()
        runBlocking { core.awaitReady() }
        val signingIn = thread {
            runBlocking {
                core.configure(DeviceSession(server.address, "d", "t", "tr"))
                core.fetchConfig()
            }
        }
        settle(20_000) { !signingIn.isAlive }
        assertEquals(7L, core.config.value?.version, "the core is signed in and knows of the question")
    }

    @AfterTest fun end() = server.close()

    @Test fun `an alert lights a phone that lies there, and the server hears of nobody until a finger comes`() {
        val app = Robolectric.buildActivity(App::class.java).setup()
        power.setIsInteractive(false)
        app.pause().stop()
        // One alert after the other: the card comes above the lock screen, the app wakes up below it, both go again.
        repeat(3) {
            power.setIsInteractive(true)
            val card = Robolectric.buildActivity(Card::class.java).setup()
            app.restart().resume()
            settle(500)
            card.pause().stop().destroy()
            power.setIsInteractive(false)
            app.pause().stop()
        }
        core.signOfLife("test")
        settle { server.told("/device/heartbeat").isNotEmpty() }
        assertEquals(0, server.told("/device/activity").size)
        assertTrue(server.told("/device/heartbeat").isNotEmpty(), "the phone itself is alive and says so")
        for (sign in server.told("/device/heartbeat")) assertNull(sign.body?.text("lastActivityAt"))

        val card = Robolectric.buildActivity(Card::class.java).setup().get()
        FbPerson(card) { core.onTouched(card) }.onKey(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_VOLUME_DOWN))
        settle(10_000) { server.told("/device/activity").isNotEmpty() }
        assertEquals(listOf("app"), server.told("/device/activity").map { it.body?.text("kind") })
    }

    @Test fun `a touch from before the clock was put right is forgotten, and the next one counts`() {
        core.reportActivity(ActivityKind.App, core.now().plusSeconds(3 * 3600))
        settle(10_000) { server.told("/device/activity").isNotEmpty() }
        core.signOfLife("test")
        settle(10_000) { server.told("/device/heartbeat").isNotEmpty() }
        assertTrue(server.told("/device/heartbeat").isNotEmpty())
        for (sign in server.told("/device/heartbeat")) assertNull(sign.body?.text("lastActivityAt"))

        val touchedAt = core.now()
        core.reportActivity(ActivityKind.Answer, touchedAt)
        settle(10_000) { server.told("/device/activity").size > 1 }
        assertEquals(listOf("app", "answer"), server.told("/device/activity").map { it.body?.text("kind") })
        val before = server.told("/device/heartbeat").size
        core.signOfLife("test")
        settle(10_000) { server.told("/device/heartbeat").size > before }
        assertEquals(touchedAt.toString(), server.told("/device/heartbeat").last().body?.text("lastActivityAt"))
    }
}
