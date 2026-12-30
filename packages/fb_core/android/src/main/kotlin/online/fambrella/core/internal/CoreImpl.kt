package online.fambrella.core.internal

import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.graphics.Bitmap
import androidx.core.app.NotificationCompat
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.*

/** Provisional: compiles, does nothing. */
internal class CoreImpl(private val app: Context) : FbCoreApi {
    fun start() = Unit
    override val session = MutableStateFlow<DeviceSession?>(null)
    override val config = MutableStateFlow<DeviceConfig?>(null)
    override val live = MutableStateFlow<LiveRequest?>(null)
    override val paused = MutableStateFlow(false)
    override suspend fun pause() = Unit
    override fun resume() = Unit
    override val http = object : DeviceHttp {
        override suspend fun get(path: String): HttpResult = HttpResult.Unreachable("provisional")
        override suspend fun post(path: String, body: JsonElement): HttpResult = HttpResult.Unreachable("provisional")
    }
    override val queue = object : OutboundQueue {
        override fun enqueue(path: String, body: JsonObject, key: String, expiresAt: Instant?, urgent: Boolean, replace: Boolean) =
            object : OutboundQueue.Ticket {
                override suspend fun stored() = Unit
                override suspend fun await(timeout: Duration): Delivery = Delivery.Waiting
            }
        override suspend fun isPending(key: String) = false
        override fun cancel(key: String) = Unit
        override val results = MutableSharedFlow<QueueResult>()
    }
    override val link = MutableStateFlow(LinkState(false, Instant.now(), LinkReason.SignedOut))
    override val service = object : ServiceHost {
        override fun attach(worker: ServiceWorker) = Unit
        override fun wake(reason: String) = Unit
        override val running = MutableStateFlow(false)
    }
    override val storage = object : DeviceStorage {
        override suspend fun read(name: String): ByteArray? = null
        override suspend fun write(name: String, bytes: ByteArray) = Unit
        override suspend fun delete(name: String) = Unit
        override suspend fun seal(bytes: ByteArray) = bytes
        override suspend fun open(sealed: ByteArray): ByteArray? = sealed
        override val context: Context = app.createDeviceProtectedStorageContext()
    }
    override val envelopes = MutableSharedFlow<Envelope>()
    override fun handle(types: Set<String>, handler: EnvelopeHandler) = Unit
    override fun handleCritical(handler: EnvelopeHandler) = Unit
    override val notifier = object : Notifier {
        override suspend fun show(envelope: Envelope) = false
        override suspend fun builder(envelope: Envelope, ring: Ring?) = builder(FbChannel.Family)
        override fun builder(channel: FbChannel, ring: Ring) = NotificationCompat.Builder(app, channel.id)
        override fun post(tag: String, notification: Notification) = false
        override fun cancel(tag: String) = Unit
        override val over = MutableSharedFlow<String>()
        override fun channelId(channel: FbChannel, ring: Ring) = channel.id
        override fun isOpen(channel: FbChannel, ring: Ring) = true
    }
    override val reminders = object : Reminders {
        override val upcoming = MutableStateFlow<List<Reminder>>(emptyList())
        override fun snooze(id: String, minutes: Int) = Unit
        override fun done(idOrTag: String) = Unit
    }
    override val faces = object : Faces {
        override suspend fun cached(face: Face, sizePx: Int): Bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        override suspend fun load(face: Face, sizePx: Int, wait: Duration): Bitmap = cached(face, sizePx)
    }
    override val guards = object : Guards {
        override val states = MutableStateFlow<Map<Guard, GuardState>>(emptyMap())
        override fun check(guard: Guard) = GuardState.Missing
        override fun refresh() = Unit
        override suspend fun fix(guard: Guard) = Unit
    }
    override val device = object : DeviceInfo {
        override fun battery() = Battery(100, false)
        override fun ringer() = Ringer.Normal
        override val network = MutableStateFlow<NetworkKind?>(null)
    }
    override val ports = Ports()
    override val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    override val appVisible = MutableStateFlow(false)
    override suspend fun awaitReady() = Unit
    override fun now(): Instant = Instant.now()
    override fun openIntent(link: String): PendingIntent = throw NotImplementedError()
    override fun localized(context: Context): Context = context
    override suspend fun fetchConfig(): DeviceConfig? = null
    override fun receipt(envelopeId: String, state: ReceiptState) = Unit
    override suspend fun act(token: String, input: String?, wait: Duration, id: String?): Delivery = Delivery.Waiting
    override suspend fun sendOk(wait: Duration): Delivery = Delivery.Waiting
    override fun reportActivity(kind: ActivityKind, at: Instant) = Unit
    override fun signOfLife(why: String) = Unit
    override fun onClear(block: suspend () -> Unit) = Unit
}
