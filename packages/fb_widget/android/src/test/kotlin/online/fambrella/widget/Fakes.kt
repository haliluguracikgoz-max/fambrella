package online.fambrella.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.net.Uri
import android.widget.RemoteViews
import java.lang.reflect.Proxy
import java.time.Duration
import java.time.Instant
import java.util.Locale
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import online.fambrella.core.ActivityKind
import online.fambrella.core.AlertPort
import online.fambrella.core.Delivery
import online.fambrella.core.DeviceConfig
import online.fambrella.core.DeviceSession
import online.fambrella.core.DeviceStorage
import online.fambrella.core.Envelope
import online.fambrella.core.Face
import online.fambrella.core.Faces
import online.fambrella.core.FbCoreApi
import online.fambrella.core.LinkState
import online.fambrella.core.OutboundQueue
import online.fambrella.core.OwnSos
import online.fambrella.core.Ports
import online.fambrella.core.QueueResult
import online.fambrella.core.SosKind
import online.fambrella.core.SosStage
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.shadows.ShadowAppWidgetManager

/** Stands for the parts of an interface that a test does not expect to be used. */
internal inline fun <reified T : Any> nothing(): T =
    Proxy.newProxyInstance(T::class.java.classLoader, arrayOf(T::class.java)) { _, method, _ ->
        error("${T::class.java.simpleName}.${method.name} is not expected here")
    } as T

/** The core as this plugin sees it, on Ayşe's phone. */
internal class FakeCore(
    private val context: Context,
    override val scope: CoroutineScope,
    override val storage: FakeStorage = FakeStorage(),
    private val clock: () -> Instant,
) : FbCoreApi by nothing() {
    override val session = MutableStateFlow<DeviceSession?>(DeviceSession("https://api.example.com", "d-1", "token", "tr"))
    override val config = MutableStateFlow<DeviceConfig?>(Samples.config(Samples.mehmet, Samples.zeynep.with(since = 45)))
    override val link = MutableStateFlow(LinkState(connected = true, since = Samples.now, heardAt = Samples.now))
    override val looksPaused = MutableStateFlow(false)
    override val leaving = MutableStateFlow(false)
    override val envelopes = MutableSharedFlow<Envelope>(extraBufferCapacity = 8)
    override val appVisible = MutableStateFlow(false)
    override val ports = Ports()
    override val faces = FakeFaces()
    var lang = "tr"

    /** What was sent, and the answer to it. */
    val sent = mutableListOf<String>()
    var answer = CompletableDeferred<Delivery>()

    /** What we have reported as a sign of life. */
    val used = mutableListOf<ActivityKind>()

    /** An "I'm OK" from before a restart. */
    var pending = false
    val results = MutableSharedFlow<QueueResult>()
    private var clear: suspend () -> Unit = {}

    override suspend fun awaitReady() = Unit

    override fun now(): Instant = clock()

    override fun localized(context: Context): Context =
        context.createConfigurationContext(Configuration(context.resources.configuration).apply { setLocale(Locale.forLanguageTag(lang)) })

    override fun openIntent(link: String): PendingIntent =
        PendingIntent.getActivity(context, link.hashCode(), Intent(Intent.ACTION_VIEW, Uri.parse("fambrella:/$link")), PendingIntent.FLAG_IMMUTABLE)

    override suspend fun sendOk(wait: Duration): Delivery {
        sent += "ok"
        return answer.await()
    }

    override suspend fun act(token: String, input: String?, wait: Duration, id: String?): Delivery {
        sent += "$token as $id"
        return answer.await()
    }

    override fun reportActivity(kind: ActivityKind, at: Instant) {
        used += kind
    }

    override fun onClear(block: suspend () -> Unit) {
        clear = block
    }

    /** The same phone after its process was killed. */
    fun restarted(scope: CoroutineScope) = FakeCore(context, scope, storage, clock).also {
        it.session.value = session.value
        it.config.value = config.value
        it.looksPaused.value = looksPaused.value
        it.ports.alert = ports.alert
    }

    /** They sign out during their own SOS. The core only clears when that is over. */
    fun leave() {
        leaving.value = true
        config.value = null
    }

    suspend fun signOut() {
        clear()
        config.value = null
        session.value = null
    }

    override val queue = object : OutboundQueue by nothing() {
        override suspend fun isPending(key: String) = pending && key == "ok"
        override val results get() = this@FakeCore.results
    }
}

/** What stays when the process ends. */
internal class FakeStorage : DeviceStorage by nothing() {
    val files = mutableMapOf<String, ByteArray>()

    override suspend fun read(name: String) = files[name]

    override suspend fun write(name: String, bytes: ByteArray) {
        files[name] = bytes
    }

    override suspend fun delete(name: String) {
        files -= name
    }
}

/** Photos of one colour, once they are [there]. */
internal class FakeFaces : Faces {
    var there = false
    var asked = 0

    override suspend fun cached(face: Face, sizePx: Int): Bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888).apply {
        eraseColor(if (there && face.photoUrl != null) 0xFF123456.toInt() else 0xFFABCDEF.toInt())
    }

    override suspend fun load(face: Face, sizePx: Int, wait: Duration): Bitmap {
        asked++
        delay(1_000)
        return cached(face, sizePx)
    }
}

internal class FakeAlert : AlertPort by nothing() {
    override val quiet = MutableStateFlow(false)
    override val sos = MutableStateFlow<OwnSos?>(null)

    fun runs(kind: SosKind, stage: SosStage = SosStage.Sent, at: Instant = Samples.now) {
        quiet.value = kind == SosKind.Silent
        sos.value = OwnSos("s-1", kind, at, stage, emptyList())
    }

    fun isOver() {
        sos.value = null
        quiet.value = false
    }

    override suspend fun emergencyNumber() = "110"
}

/** The home screen of the phone. */
@Implements(AppWidgetManager::class)
internal class Launcher : ShadowAppWidgetManager() {
    /** Each time a widget was drawn. */
    val drawn = mutableListOf<Int>()
    val lying = mutableMapOf<Int, RemoteViews>()

    /** Android does this with pictures that are too large. */
    var refuses = false

    @Implementation
    public override fun updateAppWidget(id: Int, views: RemoteViews) {
        require(!refuses) { "RemoteViews for widget update exceeds maximum bitmap memory usage" }
        drawn += id
        lying[id] = views
        super.updateAppWidget(id, views)
    }
}
