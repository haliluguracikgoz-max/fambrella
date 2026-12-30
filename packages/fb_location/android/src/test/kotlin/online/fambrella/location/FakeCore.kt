package online.fambrella.location

import android.content.Context
import android.content.ContextWrapper
import java.lang.reflect.Proxy
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.AlertPort
import online.fambrella.core.Battery
import online.fambrella.core.Delivery
import online.fambrella.core.DeviceConfig
import online.fambrella.core.DeviceHttp
import online.fambrella.core.DeviceInfo
import online.fambrella.core.DeviceSession
import online.fambrella.core.DeviceStorage
import online.fambrella.core.FbCoreApi
import online.fambrella.core.HttpResult
import online.fambrella.core.LinkState
import online.fambrella.core.NetworkKind
import online.fambrella.core.OutboundQueue
import online.fambrella.core.OwnSos
import online.fambrella.core.Ports
import online.fambrella.core.QueueResult
import online.fambrella.core.Ringer
import online.fambrella.core.SosKind
import online.fambrella.core.SosStage
import online.fambrella.core.objects

/** As much of the core as positions need on their way to the server. The server writes down what it hears, in order. */
internal class FakeCore(
    override val scope: CoroutineScope,
    private val elapsed: () -> Long,
    override val storage: Disk = Disk(),
) : FbCoreApi by pretend() {
    /** A call that has reached the server. */
    class Call(val path: String, val items: List<JsonObject>)

    val heard = ArrayList<Call>()

    val sos = MutableStateFlow<OwnSos?>(null)

    /** What the server says to positions, or null while there is no internet. */
    var answer: HttpResult? = HttpResult.Ok(200, null)

    override val session = MutableStateFlow<DeviceSession?>(DeviceSession("https://api.example.com", "d", "t", "tr"))
    override val paused = MutableStateFlow(false)
    override val config = MutableStateFlow<DeviceConfig?>(null)
    override val link = MutableStateFlow(LinkState(connected = true, since = START))
    override val ports = Ports().apply {
        alert = object : AlertPort by pretend() {
            override val sos get() = this@FakeCore.sos
        }
    }

    override fun now(): Instant = START.plusMillis(elapsed())

    /** The connection is there again, or a ping has come. */
    fun ping() {
        link.value = LinkState(connected = true, since = START, heardAt = now())
    }

    override val http = object : DeviceHttp {
        override suspend fun get(path: String): HttpResult = HttpResult.Unreachable("not needed")

        override suspend fun post(path: String, body: JsonElement): HttpResult {
            val answer = answer
            if (answer == null) {
                delay(10_000)
                return HttpResult.Unreachable("timeout")
            }
            delay(300)
            heard += Call(path, (body as JsonObject).objects("points"))
            return answer
        }
    }

    override val queue = object : OutboundQueue {
        override val results = MutableSharedFlow<QueueResult>()

        override fun enqueue(
            path: String,
            body: JsonObject,
            key: String,
            expiresAt: Instant?,
            urgent: Boolean,
            replace: Boolean,
        ): OutboundQueue.Ticket {
            heard += Call(path, body.objects("events"))
            return object : OutboundQueue.Ticket {
                override suspend fun stored() = Unit
                override suspend fun await(timeout: Duration): Delivery = Delivery.Waiting
            }
        }

        override suspend fun isPending(key: String) = false
        override fun cancel(key: String) = Unit
    }

    override val device = object : DeviceInfo {
        override fun battery() = Battery(80, false)
        override fun ringer() = Ringer.Normal
        override val network = MutableStateFlow<NetworkKind?>(null)
    }

    /** What survives the end of the process. */
    class Disk : DeviceStorage {
        val files = HashMap<String, ByteArray>()

        override val context: Context = ContextWrapper(null)
        override suspend fun read(name: String): ByteArray? = files[name]
        override suspend fun write(name: String, bytes: ByteArray) = files.set(name, bytes)

        override suspend fun delete(name: String) {
            files -= name
        }

        override suspend fun seal(bytes: ByteArray) = bytes
        override suspend fun open(sealed: ByteArray) = sealed
    }

    /** The licence of the person ends, or they have paid. */
    fun turn(off: Boolean) {
        config.value = DeviceConfig.parse(
            buildJsonObject {
                put("version", 1 + (config.value?.version ?: 0))
                put("off", off)
            },
        )
    }

    /** The person calls for help on this phone. */
    fun callForHelp() {
        sos.value = OwnSos("s", SosKind.Sos, now(), SosStage.Sending, emptyList())
    }

    companion object {
        val START: Instant = Instant.parse("2026-12-30T07:00:00Z")

        private inline fun <reified T> pretend() = Proxy.newProxyInstance(
            T::class.java.classLoader, arrayOf(T::class.java),
        ) { _, method, _ -> error("${method.name} is not needed here") } as T
    }
}
