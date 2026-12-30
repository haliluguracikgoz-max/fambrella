package online.fambrella.wear

import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import androidx.core.app.NotificationCompat
import java.lang.reflect.Proxy
import java.time.Duration
import java.time.Instant
import java.util.Locale
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.ActivityKind
import online.fambrella.core.AlertPort
import online.fambrella.core.Delivery
import online.fambrella.core.DeviceConfig
import online.fambrella.core.DeviceSession
import online.fambrella.core.DeviceStorage
import online.fambrella.core.Envelope
import online.fambrella.core.Faces
import online.fambrella.core.FbChannel
import online.fambrella.core.FbCoreApi
import online.fambrella.core.LinkState
import online.fambrella.core.Notifier
import online.fambrella.core.OutboundQueue
import online.fambrella.core.OwnSos
import online.fambrella.core.Ports
import online.fambrella.core.Ring
import online.fambrella.core.ServiceHost
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.core.SosStage
import online.fambrella.core.parseJsonObject

/** Stands for the parts of an interface that a test does not expect to be used. */
internal inline fun <reified T : Any> nothing(): T =
    Proxy.newProxyInstance(T::class.java.classLoader, arrayOf(T::class.java)) { _, method, _ ->
        error("${T::class.java.simpleName}.${method.name} is not expected here")
    } as T

internal val START: Instant = Instant.parse("2026-12-30T09:12:00Z")

/** The clock of a phone that is this far [ahead] of the right time. */
internal fun FbCoreApi.clock(ahead: Duration = Duration.ZERO) = WatchClock(this) { now().plus(ahead) }

/** The core as this plugin sees it. It remembers what it was asked for. */
internal class FakeCore(
    override val scope: CoroutineScope,
    private val texts: Context? = null,
    override val storage: FakeStorage = FakeStorage(),
    private val clock: () -> Instant = { START },
) : FbCoreApi by nothing() {
    override val session = MutableStateFlow<DeviceSession?>(DeviceSession("https://api.example.com", "d-1", "token", "tr"))
    override val config = MutableStateFlow<DeviceConfig?>(config(FAMILY))
    override val link = MutableStateFlow(LinkState(connected = true, since = START, heardAt = START))
    override val paused = MutableStateFlow(false)
    override val leaving = MutableStateFlow(false)
    override val envelopes = MutableSharedFlow<Envelope>(extraBufferCapacity = 64)
    override val appVisible = MutableStateFlow(false)
    override val ports = Ports()
    override val notifier = FakeNotifier(texts)
    override var faces: Faces = nothing()

    val ready = CompletableDeferred(Unit)
    val done = mutableListOf<String>()
    private val clearing = mutableListOf<suspend () -> Unit>()

    /** When somebody was last active, as far as we said so. */
    var activeAt: Instant? = null

    /** What the server says. It says nothing while this is [Delivery.Waiting]. */
    var server: Delivery = Delivery.Delivered(null)

    /** What the server has when it is asked for the configuration, or null when it cannot be reached. */
    var fresh: DeviceConfig? = null

    override suspend fun awaitReady() = ready.await()

    override fun now(): Instant = clock()

    override fun localized(context: Context): Context =
        context.createConfigurationContext(Configuration().apply { setLocale(Locale.forLanguageTag(session.value?.lang ?: "en")) })

    override suspend fun fetchConfig(): DeviceConfig? {
        done += "fetch"
        return fresh?.also { config.value = it }
    }

    override suspend fun act(token: String, input: String?, wait: Duration, id: String?): Delivery {
        done += listOfNotNull("act", token, id).joinToString(" ")
        return answer(wait)
    }

    override suspend fun sendOk(wait: Duration): Delivery {
        done += "ok"
        return answer(wait)
    }

    private suspend fun answer(wait: Duration): Delivery = server.also { if (it == Delivery.Waiting) delay(wait.toMillis()) }

    override fun reportActivity(kind: ActivityKind, at: Instant) {
        done += "activity ${kind.id}"
        activeAt = at
    }

    override fun openIntent(link: String): PendingIntent =
        PendingIntent.getActivity(texts, link.hashCode(), Intent(Intent.ACTION_VIEW, Uri.parse("fambrella:/$link")), PendingIntent.FLAG_IMMUTABLE)

    override fun onClear(block: suspend () -> Unit) {
        clearing += block
    }

    suspend fun signOut() {
        clearing.forEach { it() }
        config.value = null
        session.value = null
        leaving.value = false
    }

    /** They sign out during their own SOS. */
    fun leave() {
        config.value = null
        leaving.value = true
    }

    /** The same phone after its process was killed. */
    fun restarted(scope: CoroutineScope) = FakeCore(scope, texts, storage, clock).also {
        it.session.value = session.value
        it.config.value = config.value
        it.link.value = link.value
        it.paused.value = paused.value
        it.ports.alert = ports.alert
    }

    override val service = object : ServiceHost by nothing() {
        override fun wake(reason: String) = Unit
    }

    override val queue = object : OutboundQueue by nothing() {
        override fun enqueue(path: String, body: JsonObject, key: String, expiresAt: Instant?, urgent: Boolean, replace: Boolean): OutboundQueue.Ticket {
            done += "send $path $body${if (urgent) " urgent" else ""} until $expiresAt"
            return object : OutboundQueue.Ticket {
                override suspend fun stored() = Unit

                override suspend fun await(timeout: Duration) = answer(timeout)
            }
        }
    }

    companion object {
        /** The licence is over. */
        fun off(alarms: Boolean = true) = config("""{ "version": 8, "lang": "tr", "off": true, "alarms": $alarms, "summary": null }""")

        fun config(text: String): DeviceConfig = DeviceConfig.parse(parseJsonObject(text))!!

        /** Two people, and a question of one of them. */
        const val FAMILY = """{
          "version": 7, "lang": "tr", "owner": { "userId": "u-1", "displayName": "Zeynep" },
          "summary": {
            "updatedAt": "2026-12-30T09:10:00Z", "familyId": "f-1", "familyName": "Yıldız ailesi", "meId": "m-zeynep",
            "members": [
              { "memberId": "m-ayse", "name": "Ayşe", "colorIndex": 2, "photoUrl": null, "state": "ok",
                "placeName": "Ev", "since": "2026-12-30T07:05:00Z", "lastSeenAt": "2026-12-30T09:09:20Z",
                "battery": { "pct": 76, "charging": false }, "phone": "+905550000001" },
              { "memberId": "m-can", "name": "Can", "colorIndex": 6, "photoUrl": null, "state": "unreachable",
                "placeName": null, "since": null, "lastSeenAt": "2026-12-30T08:20:00Z", "battery": null, "phone": null }
            ],
            "question": { "checkinId": "c-41", "fromMemberId": "m-ayse", "fromName": "Ayşe", "askedAt": "2026-12-30T09:10:00Z",
                          "okToken": "tok-ok-41", "helpToken": "tok-help-41" },
            "sos": [],
            "nextDose": { "doseId": "d-3", "title": "Tansiyon ilacı", "at": "2026-12-30T17:00:00Z", "takenToken": "tok-dose-3" }
          }
        }"""
    }
}

internal class FakeStorage : DeviceStorage by nothing() {
    val files = mutableMapOf<String, String>()
    var broken = false

    override suspend fun read(name: String): ByteArray? = files[name]?.encodeToByteArray()

    override suspend fun write(name: String, bytes: ByteArray) {
        if (broken) throw java.io.IOException("full")
        files[name] = bytes.decodeToString()
    }

    override suspend fun delete(name: String) {
        files -= name
    }
}

internal class FakeNotifier(private val context: Context?) : Notifier by nothing() {
    override val over = MutableSharedFlow<String>(extraBufferCapacity = 64)
    val posted = mutableMapOf<String, Notification>()
    val cancelled = mutableListOf<String>()
    var allowed = true

    override fun builder(channel: FbChannel, ring: Ring) = NotificationCompat.Builder(context!!, channel.id).setSmallIcon(android.R.drawable.ic_menu_call)

    override fun post(tag: String, notification: Notification): Boolean {
        if (allowed) posted[tag] = notification
        return allowed
    }

    override fun cancel(tag: String) {
        cancelled += tag
        over.tryEmit(tag)
    }
}

/** Behaves like `fb_alert`: there is never more than one SOS, and a loud call makes a silent one loud. */
internal class FakeAlert : AlertPort {
    override val quiet = MutableStateFlow(false)
    override val sos = MutableStateFlow<OwnSos?>(null)
    val done = mutableListOf<String>()

    override fun startSos(kind: SosKind, note: String?, id: String, at: Instant?): String {
        val running = sos.value
        done += "start ${kind.id} $id${at?.let { " at $it" }.orEmpty()}"
        val next = when {
            running == null -> OwnSos(id, kind, at ?: START, SosStage.Sending, emptyList())
            kind == SosKind.Sos -> running.copy(kind = SosKind.Sos)
            else -> running
        }
        sos.value = next
        quiet.value = next.kind == SosKind.Silent
        return next.id
    }

    override fun endSos(id: String, reason: SosEnd) {
        done += "end $id ${reason.id}"
        if (sos.value?.id != id) return
        sos.value = null
        quiet.value = false
    }

    override fun startCrashCountdown(drill: Boolean) = error("not expected")

    override fun stopSound() {
        done += "stop sound"
    }

    override suspend fun emergencyNumber() = "110"
}

/** One watch in reach, unless a test says otherwise. */
internal class FakeWatches : Watches {
    var mine = listOf(Watch("w1", inReach = true))
    var others = false
    var blocked = false

    /** Every message as "node path text". */
    val sent = mutableListOf<String>()
    val items = linkedMapOf<String, ByteArray>()
    val written = mutableListOf<String>()

    override suspend fun withApp() = mine

    override suspend fun anyConnected() = others || mine.any { it.inReach }

    override suspend fun send(node: String, path: String, bytes: ByteArray): Boolean {
        if (blocked || Watch(node, inReach = true) !in mine) return false
        sent += "$node $path ${bytes.decodeToString()}"
        return true
    }

    override suspend fun put(path: String, bytes: ByteArray): Boolean {
        items[path] = bytes
        written += path
        return true
    }

    override suspend fun paths(folder: String) = items.keys.filter { it.startsWith("$folder/") }

    override suspend fun delete(path: String) {
        items -= path
    }

    /** What the watch has heard since the last time, without the texts. */
    fun heard(): List<String> = sent.map { it.substringBefore(" {") }.also { sent.clear() }
}

/** Waits for [ms] at most, as a watch does. */
internal suspend fun <T> within(ms: Long, block: suspend () -> T): T = withTimeoutOrNull(ms) { block() } ?: error("longer than $ms ms")
