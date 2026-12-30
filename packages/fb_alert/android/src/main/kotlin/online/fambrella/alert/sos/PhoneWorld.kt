package online.fambrella.alert.sos

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.alert.AlertReceiver
import online.fambrella.alert.Moment
import online.fambrella.alert.PhoneClock
import online.fambrella.alert.sms.SmsSender
import online.fambrella.alert.sms.SmsText
import online.fambrella.alert.sms.SmsWords
import online.fambrella.alert.sos.SosRecord.Sms
import online.fambrella.core.FbCoreApi
import online.fambrella.core.LocPoint
import online.fambrella.core.OutboundQueue
import online.fambrella.core.SosEnd
import online.fambrella.core.parseJsonObject

/** The phone as an SOS sees it: server, SMS, position, disk and sleep. */
internal class PhoneWorld(
    private val app: Context,
    private val core: FbCoreApi,
    private val clock: PhoneClock,
    private val marker: SosMarker,
    private val sender: SmsSender,
) : SosWorld {
    private val finder = Finder(app, core)
    private val alarms = app.getSystemService(AlarmManager::class.java)
    private val lock = app.getSystemService(PowerManager::class.java)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fambrella:sos").apply { setReferenceCounted(false) }

    override fun now(): Moment = clock.now()

    override fun time(): Instant = core.now()

    override fun setup(): SosSetup = SosSetup.of(core.config.value)

    override suspend fun load(): SosRecord? {
        core.awaitReady()
        val record = core.storage.read(FILE)?.let { SosRecord.parse(parseJsonObject(it.decodeToString())) }
        // A marker without its record would keep this phone quiet for ever.
        if (record == null) marker.write(null)
        return record
    }

    override suspend fun save(record: SosRecord?) {
        // First, because it decides whether this phone is quiet right after a restart.
        runCatching { marker.write(record) }
        if (record == null) core.storage.delete(FILE)
        else core.storage.write(FILE, record.toJson().toString().encodeToByteArray())
    }

    override suspend fun tell(id: String, body: JsonObject) = call("/device/sos", id, body)

    override suspend fun tellEnd(id: String, knownAs: String, reason: SosEnd) =
        call("/device/sos/$knownAs/end", id, buildJsonObject { put("reason", reason.id) })

    /** Always under the same key: an end takes the place of a start that nobody has heard yet, and never overtakes one. */
    private suspend fun call(path: String, id: String, body: JsonObject) {
        withTimeoutOrNull(READY_MS) { core.awaitReady() }
        // In the queue it would wait for whoever signs in here next.
        checkNotNull(core.session.value) { "signed out" }
        val ticket: OutboundQueue.Ticket =
            core.queue.enqueue(path, body, key(id), expiresAt = core.now().plus(LIFE), urgent = true, replace = true)
        // It is being sent already, so a slow disk is no reason to stop here.
        withTimeoutOrNull(READY_MS) { ticket.stored() }
    }

    override suspend fun isTelling(id: String): Boolean = core.queue.isPending(key(id))

    override fun place(): LocPoint? = listOfNotNull(core.ports.location?.last(), finder.last()).maxByOrNull { it.at }

    /** The location part of the app knows best. In case it has no answer, Android is asked at the same time. */
    override suspend fun findPlace(): LocPoint? = coroutineScope {
        val began = core.now()
        val own = async { finder.current(LOOK) }
        val known = runCatching { core.ports.location?.current(LOOK) }.getOrNull()
        val good = known != null && known.at >= began.minus(FRESH) && known.accuracy <= Finder.EXACT_M
        if (good) known.also { own.cancel() } else listOfNotNull(known, own.await()).maxByOrNull { it.at }
    }

    override val direct: Boolean get() = sender.direct

    /** With Wi-Fi many phones send SMS in airplane mode, too; so it is tried. */
    override val radioOff: Boolean
        get() = core.device.network.value == null &&
            Settings.Global.getInt(app.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) == 1

    override fun send(record: SosRecord, sms: Sms): Int = sender.send(record.id, sms, text(record, sms))

    /** What a message says. */
    fun text(record: SosRecord, sms: Sms): String {
        val words = SmsText(SmsWords.of(core.localized(app)), ZoneId.systemDefault())
        val name = record.name.ifBlank { setup().myName }
        val ending = record.ending
        return if (sms.what == Sms.What.Clear && ending != null) words.over(ending.reason, ending.confirmed, name, ending.at)
        else words.alarm(record.kind, name, record.askedAt, record.point, record.note, core.now())
    }

    /**
     * Awake for the first minutes and for short waits, asleep in between. The alarm is always set: whatever happens to
     * this process meanwhile, the SOS goes on then.
     */
    override fun awake(record: SosRecord?, againMs: Long?) {
        val stayMs = when {
            record == null -> 0
            !record.over && clock.now() - record.began < FIRST_MS -> FIRST_MS - (clock.now() - record.began)
            againMs != null && againMs < SHORT_MS -> againMs + 2000
            else -> 0
        }
        if (stayMs > 0) lock.acquire(stayMs) else if (lock.isHeld) lock.release()
        val alarm = PendingIntent.getBroadcast(
            app, 0, AlertReceiver.intent(app, AlertReceiver.WAKE), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        if (record == null || againMs == null) return alarms.cancel(alarm)
        val at = SystemClock.elapsedRealtime() + if (againMs < SHORT_MS) againMs + LATER_MS else againMs
        val exact = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()
        // The permission can be taken away between the question and the call.
        val set = exact && runCatching { alarms.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, alarm) }.isSuccess
        if (!set) alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, alarm)
    }

    /** From an alarm until the next step is done. */
    fun wake() = lock.acquire(WAKE_MS)

    companion object {
        private const val FILE = "fb_alert_sos"
        private const val KEY = "sos:"
        private const val READY_MS = 3000L

        /** The first minutes decide who gets to know. */
        private const val FIRST_MS = 200_000L
        private const val SHORT_MS = 30_000L
        private const val LATER_MS = 10_000L
        private const val WAKE_MS = 10_000L
        private val LIFE: Duration = Duration.ofHours(12)
        private val LOOK: Duration = Duration.ofSeconds(8)
        private val FRESH: Duration = Duration.ofSeconds(20)

        fun key(id: String): String = KEY + id

        /** The id of the SOS a finished call of the queue was about, or null. */
        fun idOf(key: String): String? = key.takeIf { it.startsWith(KEY) }?.removePrefix(KEY)
    }
}
