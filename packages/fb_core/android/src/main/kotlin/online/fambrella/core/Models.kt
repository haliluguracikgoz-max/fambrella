package online.fambrella.core

import java.time.Duration
import java.time.Instant
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Where the server is and how this phone proves who it is. */
data class DeviceSession(val apiBase: String, val deviceId: String, val deviceToken: String, val lang: String) {
    /** Leaves out the token, so that it cannot end up in a log. */
    override fun toString() = "DeviceSession($lang)"
}

/** A request for frequent positions. */
data class LiveRequest(val until: Instant, val intervalSec: Int) {
    companion object {
        /** Reads it, or null when there is none. */
        fun parse(json: JsonObject?): LiveRequest? {
            val until = json?.time("until") ?: return null
            return LiveRequest(until, (json.int("intervalSec") ?: 10).coerceIn(2, 600))
        }
    }
}

/**
 * The configuration of this phone as the server sends it. Every part has a harmless default, so a missing or broken
 * part never takes the others with it. [raw] is the untouched original for parts that are not modelled here.
 */
class DeviceConfig private constructor(val raw: JsonObject) {
    /** Changes whenever anything in here changes. */
    val version: Long = raw.long("version") ?: 0

    /**
     * Fambrella is off on this phone, because the licence of the person has ended. Only the server decides that, and
     * only once nothing of theirs runs any more. Nothing on the phone may look as if somebody watched over them.
     */
    val off: Boolean = raw.bool("off") ?: false

    /** Whether SOS and sirens work. False only together with [off]; then the phone stands still as in a pause. */
    val alarms: Boolean = !off || raw.bool("alarms") ?: true

    /** Language of the texts in here. */
    val lang: String? = raw.text("lang")

    val owner: Owner = Owner(raw.obj("owner") ?: empty)
    val tracking: Tracking = Tracking(raw.obj("tracking") ?: empty)
    val geofences: List<Geofence> = raw.objects("geofences").mapNotNull(Geofence::parse)

    /** Whether somebody wants to know when this person does not move. */
    val inactivityEnabled: Boolean = raw.obj("inactivity")?.bool("enabled") ?: false
    val crash: CrashRules = CrashRules(raw.obj("crash") ?: empty)

    /** Battery percentage at which the close contacts are told. */
    val batteryAlertPct: Int = (raw.obj("battery")?.int("alertPct") ?: 15).coerceIn(1, 90)
    val sos: SosRules = SosRules(raw.obj("sos") ?: empty)

    /** Only what the person allows on the lock screen. */
    val healthCard: HealthCard? = raw.obj("healthCard")?.let(::HealthCard)
    val reminders: List<Reminder> = raw.objects("reminders").mapNotNull(Reminder::parse)

    /** The family at a glance, for widget and watch. */
    val summary: Summary? = raw.obj("summary")?.let(::Summary)

    override fun toString() = "DeviceConfig($version)"

    companion object {
        private val empty = JsonObject(emptyMap())

        /** Reads a configuration. Null only when it has no version, which means it is something else. */
        fun parse(json: JsonObject?): DeviceConfig? = json?.takeIf { it.long("version") != null }?.let(::DeviceConfig)
    }
}

/** The person who is signed in. */
class Owner internal constructor(json: JsonObject) {
    val userId: String? = json.text("userId")
    val displayName: String? = json.text("displayName")
    val families: List<OwnFamily> = json.objects("families").mapNotNull { f ->
        f.text("familyId")?.let {
            OwnFamily(it, f.text("familyName").orEmpty(), f.text("memberId"), f.text("role"), f.bool("simpleMode") ?: false)
        }
    }
}

/** A family the person belongs to. */
data class OwnFamily(
    val familyId: String,
    val familyName: String,
    val memberId: String?,
    val role: String?,
    val simpleMode: Boolean,
)

/** How positions are collected. */
class Tracking internal constructor(json: JsonObject) {
    val enabled: Boolean = json.bool("enabled") ?: false

    /** How many people can see the position. */
    val viewerCount: Int = json.int("viewerCount") ?: 0
    val movingIntervalSec: Int = (json.int("movingIntervalSec") ?: 45).coerceIn(5, 3600)
    val movingDistanceM: Int = (json.int("movingDistanceM") ?: 75).coerceIn(5, 5000)
    val stillHeartbeatMin: Int = (json.int("stillHeartbeatMin") ?: 15).coerceIn(5, 120)

    /** Use [FbCoreApi.live] instead: it also knows about later messages. */
    val live: LiveRequest? = LiveRequest.parse(json.obj("live"))
}

/** A place whose arrivals and departures are reported. */
data class Geofence(val placeId: String, val lat: Double, val lng: Double, val radiusM: Int) {
    companion object {
        /** Reads it, or null when it has no usable position. */
        fun parse(json: JsonObject): Geofence? {
            val lat = json.double("lat")?.takeIf { it in -90.0..90.0 } ?: return null
            val lng = json.double("lng")?.takeIf { it in -180.0..180.0 } ?: return null
            return Geofence(json.text("placeId") ?: return null, lat, lng, (json.int("radiusM") ?: 150).coerceIn(50, 5000))
        }
    }
}

/** Crash detection. */
class CrashRules internal constructor(json: JsonObject) {
    val enabled: Boolean = json.bool("enabled") ?: false

    /** `low`, `normal` or `high`. */
    val sensitivity: String = json.text("sensitivity")?.takeIf { it in setOf("low", "normal", "high") } ?: "normal"
    val countdownSec: Int = (json.int("countdownSec") ?: 30).coerceIn(10, 120)
}

/** Everything an SOS needs without internet. */
class SosRules internal constructor(json: JsonObject) {
    /** The SOS the server believes is running from this person. */
    val activeId: String? = json.text("activeId")
    val holdMs: Int = (json.int("holdMs") ?: 2000).coerceIn(500, 10_000)

    /** After this long without an answer from the server the SMS goes out. */
    val serverTimeoutMs: Int = (json.int("serverTimeoutMs") ?: 8000).coerceIn(2000, 60_000)
    val smsRecipients: List<SmsRecipient> = recipients(json, "smsRecipients").orEmpty()

    /** Who gets the SMS of a silent SOS. Null when a configuration from before does not say it: then nobody may. */
    val silentSmsRecipients: List<SmsRecipient>? = recipients(json, "silentSmsRecipients")

    private fun recipients(json: JsonObject, key: String): List<SmsRecipient>? {
        if (json[key] !is JsonArray) return null
        return json.objects(key).mapNotNull { r ->
            r.text("phone")?.takeIf(String::isNotBlank)?.let { SmsRecipient(r.text("name").orEmpty(), it) }
        }
    }
}

/** Somebody who gets the SOS as an SMS. */
data class SmsRecipient(val name: String, val phone: String)

/** What helpers may see on the lock screen. */
class HealthCard internal constructor(json: JsonObject) {
    val name: String? = json.text("name")

    /** `1984-05-17`, or null. */
    val birthDate: String? = json.text("birthDate")
    val bloodType: String? = json.text("bloodType")
    val allergies: List<String> = json.texts("allergies")
    val conditions: List<String> = json.texts("conditions")
    val notes: String? = json.text("notes")
    val medicines: List<Medicine> = json.objects("medicines").mapNotNull { m ->
        m.text("name")?.let { Medicine(it, m.text("dose")) }
    }
    val contacts: List<Contact> = json.objects("contacts").mapNotNull { c ->
        c.text("phone")?.takeIf(String::isNotBlank)?.let { Contact(c.text("name").orEmpty(), it, c.text("relation")) }
    }

    /** A medicine the person takes. */
    data class Medicine(val name: String, val dose: String?)

    /** Somebody to call. */
    data class Contact(val name: String, val phone: String, val relation: String?)

    /** Leaves out everything, so that it cannot end up in a log. */
    override fun toString() = "HealthCard"
}

/** A reminder that rings on this phone, with or without internet. */
data class Reminder(
    val id: String,
    val at: Instant,
    /** `dose`, `event`, `mood` or `timer`. */
    val kind: String,
    val title: String,
    val body: String,
    val channel: FbChannel,
    val link: String?,
    val tag: String,
    /** True for `sound: urgent`. */
    val urgent: Boolean,
    val repeatEveryMin: Int?,
    /** After this it lies there without a sound, still with its buttons. Null: it repeats until [expiresAt]. */
    val repeatUntil: Instant?,
    val expiresAt: Instant,
    val actions: List<Action>,
    val raw: JsonObject,
) {
    companion object {
        /** Reads it, or null when id, time or title are missing. */
        fun parse(json: JsonObject): Reminder? {
            val id = json.text("id") ?: return null
            val at = json.time("at") ?: return null
            return Reminder(
                id = id,
                at = at,
                kind = json.text("kind") ?: "event",
                title = json.text("title") ?: return null,
                body = json.text("body").orEmpty(),
                channel = FbChannel.of(json.text("channel")),
                link = json.text("link"),
                tag = json.text("tag") ?: "reminder:$id",
                urgent = json.text("sound") == "urgent",
                repeatEveryMin = json.int("repeatEveryMin")?.takeIf { it > 0 },
                repeatUntil = json.time("repeatUntil"),
                expiresAt = json.time("expiresAt")?.takeIf { it > at } ?: at.plusSeconds(3600),
                actions = Action.parseAll(json),
                raw = json,
            )
        }
    }
}

/** The family at a glance. */
class Summary internal constructor(val raw: JsonObject) {
    val updatedAt: Instant? = raw.time("updatedAt")
    val familyId: String? = raw.text("familyId")
    val familyName: String = raw.text("familyName").orEmpty()

    /** The member record of the person who is signed in. */
    val meId: String? = raw.text("meId")
    val members: List<SummaryMember> = raw.objects("members").mapNotNull(SummaryMember::parse)
    val question: SummaryQuestion? = raw.obj("question")?.let(SummaryQuestion::parse)
    val sos: List<SummarySos> = raw.objects("sos").mapNotNull(SummarySos::parse)
    val nextDose: SummaryDose? = raw.obj("nextDose")?.let(SummaryDose::parse)
}

/** A family member in the [Summary]. */
data class SummaryMember(
    val memberId: String,
    val name: String,
    val colorIndex: Int,
    val photoUrl: String?,
    /** `ok`, `low_battery`, `unreachable`, `off`, `paused`, `sos` or `hidden`. */
    val state: String,
    val placeName: String?,
    val since: Instant?,
    val lastSeenAt: Instant?,
    val battery: Battery?,
    val phone: String?,
) {
    /** For [Faces]. */
    val face: Face get() = Face(name, colorIndex, photoUrl)

    companion object {
        /** Reads it, or null without an id. */
        fun parse(json: JsonObject): SummaryMember? {
            return SummaryMember(
                memberId = json.text("memberId") ?: return null,
                name = json.text("name").orEmpty(),
                colorIndex = json.int("colorIndex") ?: 0,
                photoUrl = json.text("photoUrl"),
                state = json.text("state") ?: "ok",
                placeName = json.text("placeName"),
                since = json.time("since"),
                lastSeenAt = json.time("lastSeenAt"),
                battery = json.obj("battery")?.let { b -> b.int("pct")?.let { Battery(it, b.bool("charging") ?: false) } },
                phone = json.text("phone"),
            )
        }
    }
}

/** An open "How are you?" for this person. The tokens go into [FbCoreApi.act]. */
data class SummaryQuestion(
    val checkinId: String,
    val fromMemberId: String?,
    val fromName: String,
    val askedAt: Instant?,
    val okToken: String?,
    val helpToken: String?,
) {
    companion object {
        /** Reads it, or null without an id. */
        fun parse(json: JsonObject): SummaryQuestion? {
            return SummaryQuestion(
                checkinId = json.text("checkinId") ?: return null,
                fromMemberId = json.text("fromMemberId"),
                fromName = json.text("fromName").orEmpty(),
                askedAt = json.time("askedAt"),
                okToken = json.text("okToken"),
                helpToken = json.text("helpToken"),
            )
        }
    }
}

/** An SOS that is running in the family. */
data class SummarySos(
    val sosId: String,
    val memberId: String?,
    val name: String,
    val kind: String,
    val startedAt: Instant?,
) {
    companion object {
        /** Reads it, or null without an id. */
        fun parse(json: JsonObject): SummarySos? {
            return SummarySos(
                sosId = json.text("sosId") ?: return null,
                memberId = json.text("memberId"),
                name = json.text("name").orEmpty(),
                kind = json.text("kind") ?: "sos",
                startedAt = json.time("startedAt"),
            )
        }
    }
}

/** The next dose of a medicine. The token goes into [FbCoreApi.act]. [tag] is the one of its reminder on this phone. */
data class SummaryDose(val doseId: String, val title: String, val at: Instant?, val takenToken: String?, val tag: String?) {
    /**
     * The reminder that a press on this button answers, or null. Too early the server does not take the answer, and then
     * the phone has to ring at its time.
     */
    fun endedBy(token: String, now: Instant): String? = tag.takeIf { token == takenToken && at != null && now >= at.minus(EARLY) }

    companion object {
        /** The server takes "taken" from here on, see `POST /doses/:id`. */
        private val EARLY = Duration.ofHours(3)

        /** Reads it, or null without an id. */
        fun parse(json: JsonObject): SummaryDose? {
            val id = json.text("doseId") ?: return null
            return SummaryDose(id, json.text("title").orEmpty(), json.time("at"), json.text("takenToken"), json.text("tag"))
        }
    }
}

/** A position as the server wants it. */
data class LocPoint(
    val at: Instant,
    val lat: Double,
    val lng: Double,
    val accuracy: Float,
    val speed: Float? = null,
    val heading: Float? = null,
    val altitude: Double? = null,
    /** `still`, `walking`, `vehicle` or `unknown`. */
    val motion: String = "unknown",
    /** `live`, `moving`, `still`, `geofence`, `sos` or `manual`. */
    val source: String,
    val mock: Boolean = false,
) {
    /** The body for the server. */
    fun toJson(): JsonObject = buildJsonObject {
        put("at", at.toIso())
        put("lat", lat)
        put("lng", lng)
        put("accuracy", accuracy)
        put("speed", speed?.let(::JsonPrimitive) ?: JsonNull)
        put("heading", heading?.let(::JsonPrimitive) ?: JsonNull)
        put("altitude", altitude?.let(::JsonPrimitive) ?: JsonNull)
        put("motion", motion)
        put("source", source)
        put("mock", mock)
    }

    /** Leaves out the position, so that it cannot end up in a log. */
    override fun toString() = "LocPoint($source)"

    companion object {
        /** Reads a position, or null when it has no usable coordinates. */
        fun parse(json: JsonObject?): LocPoint? {
            json ?: return null
            return LocPoint(
                at = json.time("at") ?: return null,
                lat = json.double("lat")?.takeIf { it in -90.0..90.0 } ?: return null,
                lng = json.double("lng")?.takeIf { it in -180.0..180.0 } ?: return null,
                accuracy = json.double("accuracy")?.toFloat() ?: 0f,
                speed = json.double("speed")?.toFloat(),
                heading = json.double("heading")?.toFloat(),
                altitude = json.double("altitude"),
                motion = json.text("motion") ?: "unknown",
                source = json.text("source") ?: "manual",
                mock = json.bool("mock") ?: false,
            )
        }
    }
}

/** The battery as the server wants it. */
fun Battery.toJson(): JsonObject = buildJsonObject {
    put("pct", pct)
    put("charging", charging)
}
