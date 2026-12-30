package online.fambrella.core

import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.graphics.Bitmap
import androidx.core.app.NotificationCompat
import java.time.Duration
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/**
 * What the native core offers to the other plugins. Get it with [FbCore.get].
 *
 * Everything here works without Flutter, on any thread, and never blocks the caller. The state is read from disk
 * in the background after the process has started: until [awaitReady] has returned, [session] and [config] are null
 * even though somebody is signed in.
 */
interface FbCoreApi {
    /** The device this phone is signed in as, or null. Workers and receivers do nothing while it is null. */
    val session: StateFlow<DeviceSession?>

    /** The last configuration from the server. Kept across restarts, so it is also there without internet. */
    val config: StateFlow<DeviceConfig?>

    /**
     * The request for frequent positions that is valid right now, or null. Joined from the configuration, the
     * `live.start` and `live.end` envelopes and every server answer; becomes null by itself when its time is up.
     */
    val live: StateFlow<LiveRequest?>

    /** Direct calls to `/v1/device/…` for things that are worthless later. Everything else belongs into [queue]. */
    val http: DeviceHttp

    /** Calls that must arrive, also after a restart of the app or the phone. */
    val queue: OutboundQueue

    /** The permanent connection to the server. */
    val link: StateFlow<LinkState>

    /** The one foreground service of the app. Attach a [ServiceWorker] in your initializer. */
    val service: ServiceHost

    /** Encrypted storage that can be read before the phone is unlocked for the first time. */
    val storage: DeviceStorage

    /** Every envelope once, after its handler has run. For onlookers such as the watch; use [handle] to take over. */
    val envelopes: SharedFlow<Envelope>

    /** Takes over these envelope types instead of the plain notification. The last handler for a type wins. */
    fun handle(types: Set<String>, handler: EnvelopeHandler)

    /** Notification channels, notifications and their buttons. */
    val notifier: Notifier

    /** Alarms for medicines, appointments and moods that ring without internet. */
    val reminders: Reminders

    /** Round pictures of family members. */
    val faces: Faces

    /** What Android allows this app to do. */
    val guards: Guards

    /** Battery, ringer and network of this phone. */
    val device: DeviceInfo

    /** What the plugins offer each other, so that none of them depends on another one. */
    val ports: Ports

    /** For work that must outlive a receiver or an activity. A failure in one job never stops another. */
    val scope: CoroutineScope

    /** True while a screen of the app is visible. */
    val appVisible: StateFlow<Boolean>

    /** Waits until the stored state has been read. Call it first wherever "nobody is signed in" would matter. */
    suspend fun awaitReady()

    /** The time on the server's clock. Use it for every `at` that is sent and to compare with server times. */
    fun now(): Instant

    /** Opens the app at a path such as `/sos/…`. For notifications, widgets and tiles. */
    fun openIntent(link: String): PendingIntent

    /** A context whose texts are in the language chosen in the app. Read every string through it. */
    fun localized(context: Context): Context

    /** Asks the server for the configuration now. Null when it cannot be reached; [config] keeps the old one. */
    suspend fun fetchConfig(): DeviceConfig?

    /** Tells the server what became of an envelope. `delivered` and `shown` are reported by the core itself. */
    fun receipt(envelopeId: String, state: ReceiptState)

    /**
     * Presses a server button: sends the token at once and waits up to [wait] for the answer. [Delivery.Waiting]
     * means there is no connection right now; it is still sent as soon as there is one.
     */
    suspend fun act(token: String, input: String? = null, wait: Duration = Duration.ofSeconds(8)): Delivery

    /** Sends "I'm OK" to the family and answers every open question. Same waiting as [act]. */
    suspend fun sendOk(wait: Duration = Duration.ofSeconds(8)): Delivery

    /** Something the person did just now. Kept for the sign of life and reported when somebody is worried. */
    fun reportActivity(kind: ActivityKind, at: Instant = now())

    /** Runs on sign-out before the credentials are deleted. Delete here whatever your plugin has stored. */
    fun onClear(block: suspend () -> Unit)
}

/** Takes over an envelope type, for example the siren. Called with a wake lock held, never twice for the same id. */
fun interface EnvelopeHandler {
    /**
     * Returns true when the person has been told. With false, or when it throws or needs longer than 10 seconds,
     * the core shows the plain notification, so that a bug never swallows an emergency.
     */
    suspend fun onEnvelope(envelope: Envelope): Boolean
}

/** Calls to the server with the device token. Paths start with `/device/`. Times out after 10 seconds. */
interface DeviceHttp {
    /** Reads from the server. */
    suspend fun get(path: String): HttpResult

    /** Sends to the server. The body goes out as JSON. */
    suspend fun post(path: String, body: JsonElement): HttpResult
}

/** What became of a call. Nothing is ever thrown, except the cancellation of the caller. */
sealed interface HttpResult {
    /** The server did it. */
    data class Ok(val code: Int, val body: JsonElement?) : HttpResult {
        override fun toString() = "Ok($code)"
    }

    /** The server answered with an error. [message] is in the person's language and fit to show. */
    data class Refused(val code: Int, val error: String?, val message: String?, val retryAfter: Duration? = null) :
        HttpResult {
        override fun toString() = "Refused($code, $error)"
    }

    /** No answer: no network, server not reachable, or too slow. */
    data class Unreachable(val why: String) : HttpResult

    /** True when the server did it. */
    val ok: Boolean get() = this is Ok

    /** The answer when it is a JSON object. */
    val json: JsonObject? get() = (this as? Ok)?.body as? JsonObject
}

/** Calls that survive restarts. Same key: strictly in order. Different keys never wait for each other. */
interface OutboundQueue {
    /**
     * Hands over a call and returns at once. Calls with the same [key] are sent one after the other.
     *
     * [urgent] calls have connections of their own and are retried within seconds; use it for emergencies and for
     * answers somebody is waiting for. [replace] drops earlier calls with the same key that were not sent yet.
     * After [expiresAt] (24 hours by default) the call is given up.
     */
    fun enqueue(
        path: String,
        body: JsonObject,
        key: String = path,
        expiresAt: Instant? = null,
        urgent: Boolean = false,
        replace: Boolean = false,
    ): Ticket

    /** True while a call with this key waits, also from before a restart. */
    suspend fun isPending(key: String): Boolean

    /** Gives up the waiting calls with this key. */
    fun cancel(key: String)

    /** Every call that was finished, also those that were handed over before a restart. */
    val results: SharedFlow<QueueResult>

    /** One call that was handed over. */
    interface Ticket {
        /** Returns when the call is safely on disk. */
        suspend fun stored()

        /** Waits for the end of the call, at most [timeout], and returns [Delivery.Waiting] when it still waits. */
        suspend fun await(timeout: Duration): Delivery
    }
}

/** The end of a queued call. */
data class QueueResult(val path: String, val key: String, val delivery: Delivery)

/** What became of a queued call. */
sealed interface Delivery {
    /** The server has it. */
    data class Delivered(val body: JsonObject?) : Delivery {
        override fun toString() = "Delivered"
    }

    /** The server does not want it; trying again is useless. [message] is fit to show. */
    data class Refused(val code: Int, val error: String?, val message: String?) : Delivery

    /** It could not be sent in time. */
    data object Expired : Delivery

    /** Not sent yet. The core keeps trying. */
    data object Waiting : Delivery
}

/** State of the permanent connection. */
data class LinkState(
    val connected: Boolean,
    /** Since when it is like this. */
    val since: Instant,
    /** Why there is no connection. Null while connected. */
    val reason: LinkReason? = null,
    /** When the server was last heard. */
    val heardAt: Instant? = null,
)

/** Why there is no connection to the server. [id] is what Dart gets. */
enum class LinkReason(val id: String) {
    SignedOut("signedOut"),
    Starting("starting"),
    NoNetwork("noNetwork"),
    Unreachable("unreachable"),
    Silent("silent"),
    Restarting("restarting"),
    Replaced("replaced"),
    Refused("refused"),
}

/** The one foreground service of the app. It runs for as long as somebody is signed in. */
interface ServiceHost {
    /** Attaches work. Call it in your initializer; it is started and stopped by [ServiceWorker.wanted]. */
    fun attach(worker: ServiceWorker)

    /**
     * Call it from every receiver of your own (geofence, widget, tile, activity transition …). Brings the service
     * back when it was killed. Where Android refuses that, waiting envelopes are fetched once instead.
     */
    fun wake(reason: String)

    /** True while the service is in the foreground. */
    val running: StateFlow<Boolean>
}

/** Work that lives in the foreground service. */
interface ServiceWorker {
    /** Short and unique, for the diary. */
    val id: String

    /** Whether it should run now, usually derived from the configuration and the permissions. */
    val wanted: StateFlow<Boolean>

    /** Foreground service types it needs, for example `FOREGROUND_SERVICE_TYPE_LOCATION`, or 0. */
    val serviceTypes: Int

    /** Its line in the ongoing notification, already in the person's language, or null. */
    val status: StateFlow<String?>

    /**
     * Does the work until it is cancelled. Started only once the service is in the foreground with [serviceTypes].
     * When it returns or throws although it is still wanted, it is started again after a pause.
     */
    suspend fun run()
}

/** Small files, encrypted with a key in the Android Keystore and readable before the first unlock after a restart. */
interface DeviceStorage {
    /** Reads a file, or null when it does not exist or cannot be read. */
    suspend fun read(name: String): ByteArray?

    /** Writes a file completely or not at all. */
    suspend fun write(name: String, bytes: ByteArray)

    /** Deletes a file. */
    suspend fun delete(name: String)

    /** Encrypts something for a database of your own. */
    suspend fun seal(bytes: ByteArray): ByteArray

    /** Decrypts what [seal] made, or null. */
    suspend fun open(sealed: ByteArray): ByteArray?

    /** Use this context to open databases or preferences of your own, or they are missing before the first unlock. */
    val context: Context
}

/** Notifications. Every one has a tag; the same tag replaces the earlier one. */
interface Notifier {
    /** Shows the `notify` part of an envelope as it is. Returns false when Android does not let us show it. */
    suspend fun show(envelope: Envelope): Boolean

    /** The notification [show] would make, to add a full-screen intent or a layout before [post]. */
    suspend fun builder(envelope: Envelope): NotificationCompat.Builder

    /** An empty notification on one of our channels, with our icon and colour. */
    fun builder(channel: FbChannel, loud: Boolean = false): NotificationCompat.Builder

    /** Shows a notification under a tag. Returns false when Android does not let us show it. */
    fun post(tag: String, notification: Notification): Boolean

    /** Removes a notification and stops repeating the reminder behind it. */
    fun cancel(tag: String)

    /** The id of a channel. [loud] is the version that rings like an alarm. */
    fun channelId(channel: FbChannel, loud: Boolean = false): String

    /** True when notifications on this channel can be seen and heard. */
    fun isOpen(channel: FbChannel): Boolean
}

/** The notification channels. [id] is what the server sends. */
enum class FbChannel(val id: String) {
    Sos("sos"),
    Siren("siren"),
    Checkin("checkin"),
    Safety("safety"),
    Arrivals("arrivals"),
    Meds("meds"),
    Chat("chat"),
    Calendar("calendar"),
    Lists("lists"),
    Mood("mood"),
    Family("family"),
    Service("service"),
    Health("health");

    companion object {
        /** The channel with this id; anything unknown goes to [Family], so that nothing is lost. */
        fun of(id: String?): FbChannel = entries.firstOrNull { it.id == id } ?: Family
    }
}

/**
 * Reminders that ring on time without internet. They come with the configuration. A reminder that is due becomes an
 * [Envelope] of type `reminder.<kind>` with the reminder as data, so a handler can take it over, for example the
 * safety timer.
 */
interface Reminders {
    /** What is planned, soonest first. */
    val upcoming: StateFlow<List<Reminder>>

    /** Reminds again after some minutes. */
    fun snooze(id: String, minutes: Int = 10)

    /** Stops a reminder for good, because it was answered. Takes the id or the tag. */
    fun done(idOrTag: String)
}

/** Round pictures of family members. */
interface Faces {
    /** The picture we have now: the photo if it is on the phone, otherwise the initials on the member's colour. */
    suspend fun cached(face: Face, sizePx: Int): Bitmap

    /** The photo, loaded if necessary. Falls back to the initials after [wait]. */
    suspend fun load(face: Face, sizePx: Int, wait: Duration = Duration.ofSeconds(5)): Bitmap
}

/** What the app needs from Android to do its job. [id] is the name in Dart and in the sign of life. */
enum class Guard(val id: String) {
    Notifications("notifications"),
    Location("location"),
    BackgroundLocation("backgroundLocation"),
    ExactAlarm("exactAlarm"),
    FullScreen("fullScreen"),
    SilentOverride("silentOverride"),
    Battery("battery"),
    Motion("motion"),
    Sms("sms");

    companion object {
        /** The guard with this id, or null. */
        fun of(id: String?): Guard? = entries.firstOrNull { it.id == id }
    }
}

/** Whether a [Guard] is in order. */
enum class GuardState(val id: String) {
    Ok("ok"),
    Missing("missing"),
    Unavailable("unavailable"),
}

/** Checks and repairs what Android allows this app to do. */
interface Guards {
    /** The last known state of all guards. Changes when the person comes back from the settings. */
    val states: StateFlow<Map<Guard, GuardState>>

    /** Looks now. */
    fun check(guard: Guard): GuardState

    /** Looks at all of them again and updates [states]. */
    fun refresh()

    /** Shows the permission dialog or the right settings screen. Returns when the person is back. */
    suspend fun fix(guard: Guard)
}

/** What this phone knows about itself. */
interface DeviceInfo {
    /** Charge and whether it is charging. */
    fun battery(): Battery

    /** Normal, vibrate or silent. */
    fun ringer(): Ringer

    /** The network in use, or null without one. */
    val network: StateFlow<NetworkKind?>
}

/** Charge of the battery in percent. */
data class Battery(val pct: Int, val charging: Boolean)

/** Ringer mode, with the name the server uses. */
enum class Ringer(val id: String) { Normal("normal"), Vibrate("vibrate"), Silent("silent") }

/** Kind of network, with the name the server uses. */
enum class NetworkKind(val id: String) { Wifi("wifi"), Cellular("cellular"), Other("other") }

/** What somebody did, with the name the server uses. */
enum class ActivityKind(val id: String) {
    Unlock("unlock"),
    Steps("steps"),
    Motion("motion"),
    App("app"),
    Answer("answer"),
}

/** What became of an envelope, with the name the server uses. */
enum class ReceiptState(val id: String) {
    Delivered("delivered"),
    Shown("shown"),
    Ringing("ringing"),
    Answered("answered"),
    Failed("failed"),
}

/** The small contracts between the plugins. Each is null until the plugin has started, or when it is not installed. */
class Ports {
    /** Set by `fb_location`. */
    @Volatile var location: LocationPort? = null

    /** Set by `fb_alert`. */
    @Volatile var alert: AlertPort? = null
}

/** What `fb_location` offers to the others. */
interface LocationPort {
    /** The last known position without waiting, however old it is. */
    fun last(): LocPoint?

    /** A fresh position, or the best one there is when the time is up. */
    suspend fun current(timeout: Duration = Duration.ofSeconds(8)): LocPoint?
}

/** What `fb_alert` offers to the others: widget, watch and crash detection. */
interface AlertPort {
    /** The SOS that is running from this phone, or null. */
    val activeSosId: StateFlow<String?>

    /** Starts an SOS and returns its id at once. Works offline. A repeated id is the same SOS. */
    fun startSos(kind: SosKind, note: String? = null, id: String = UUID.randomUUID().toString()): String

    /** Ends an SOS of this phone. */
    fun endSos(id: String, reason: SosEnd)

    /** Starts the countdown after a suspected crash. */
    fun startCrashCountdown(drill: Boolean = false)

    /** Stops siren and alarm sound on this phone. */
    fun stopSound()

    /** The emergency number of the country the phone is in. */
    suspend fun emergencyNumber(): String
}

/** Kind of an SOS, with the name the server uses. */
enum class SosKind(val id: String) { Sos("sos"), Silent("silent"), Crash("crash") }

/** How an SOS ended, with the name the server uses. */
enum class SosEnd(val id: String) { Safe("safe"), Mistake("mistake") }
