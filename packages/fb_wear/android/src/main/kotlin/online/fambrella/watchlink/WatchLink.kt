// The watch link: every name and every shape that the phone and the watch exchange.
//
// This file is the one source for both sides. packages/fb_wear keeps a copy of it, byte for byte.
// It needs kotlinx-serialization-json and nothing else. One example per message: wear/PROTOCOL.md.
// The contract behind it: docs/api/device.md, "Watch link". "Added" marks what goes beyond that text.

package online.fambrella.watchlink

import java.nio.ByteBuffer
import java.security.MessageDigest
import java.time.Instant
import java.time.format.DateTimeParseException
import java.util.UUID
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement

object WatchLink {
    // Capabilities, named in res/values/wear.xml of each app.
    const val CAPABILITY_PHONE = "fambrella_phone"
    const val CAPABILITY_WATCH = "fambrella_watch"

    // Data items, phone to watch. The payload is the raw data of the item, not a DataMap.
    const val SUMMARY = "/summary" // JSON of Summary, sent urgent
    const val AVATAR = "/avatar" // Added, optional: /avatar/<memberId>, a square JPEG, PNG or WebP of 96 px

    // Messages, watch to phone. JSON with a requestId; each is answered with RESULT.
    const val REFRESH = "/refresh" // Refresh
    const val OK = "/ok" // Ok
    const val ASK = "/ask" // Ask
    const val ANSWER = "/answer" // Answer
    const val SOS_START = "/sos/start" // SosStart
    const val SOS_END = "/sos/end" // SosEnd
    const val SIREN_ANSWER = "/siren/answer" // SirenAnswer
    const val OPEN = "/open" // Open

    // Messages, phone to watch.
    const val RESULT = "/result" // Result
    const val ALERT = "/alert" // Envelope, forwarded as it came
    const val ALERT_END = "/alert/end" // AlertEnd

    /**
     * Added: phone notifications that are also sent as an ALERT carry this bridge tag
     * (`NotificationCompat.WearableExtender().setBridgeTag`), so that the wrist shows them once.
     */
    const val BRIDGE_TAG = "fambrella_alert"

    val json = Json {
        ignoreUnknownKeys = true // a newer peer may send more
        coerceInputValues = true // and values this version does not know
        explicitNulls = false
        encodeDefaults = true
    }

    inline fun <reified T> encode(message: T): ByteArray = json.encodeToString(message).encodeToByteArray()

    /** Null when the bytes are not what they should be: a broken message must never crash the other side. */
    inline fun <reified T> decode(bytes: ByteArray): T? =
        try {
            json.decodeFromString<T>(bytes.decodeToString())
        } catch (_: IllegalArgumentException) {
            null
        }
}

/** Times travel as ISO 8601 in UTC, like everywhere in the API. */
fun String.toMillis(): Long? =
    try {
        Instant.parse(this).toEpochMilli()
    } catch (_: DateTimeParseException) {
        null
    }

fun Long.toIso(): String = Instant.ofEpochMilli(this).toString()

/**
 * The id of the SOS that takes the place of a "Yardım lazım" which did not get through: made from its token, so that
 * watch, phone and server all arrive at the same one.
 */
fun helpSosId(token: String): String {
    val hash = ByteBuffer.wrap(MessageDigest.getInstance("SHA-256").digest("help:$token".encodeToByteArray()))
    val high = hash.long and 0xF000L.inv() or 0x8000L // version 8
    val low = hash.long and (3L shl 62).inv() or (1L shl 63) // the usual variant
    return UUID(high, low).toString()
}

// ---- /summary ----

@Serializable
data class Summary(
    val updatedAt: String,
    val lang: String = "en",
    val emergencyNumber: String = "112",
    /** Added: false when nobody is signed in on the phone. Everything about the family is then left out. */
    val signedIn: Boolean = true,
    /** Added: the licence is over, so Fambrella is off on the phone. Everything about the family is then left out. */
    val off: Boolean = false,
    /** Added: false only while [off], and only where an SOS from this phone and its watch would then reach nobody. */
    val alarms: Boolean = true,
    val familyId: String? = null,
    val familyName: String? = null,
    val meId: String? = null,
    val members: List<Member> = emptyList(),
    val question: Question? = null,
    val sos: List<Sos> = emptyList(),
    /**
     * Added: the running emergency of the wearer as far as this phone knows it. Null as soon as it is over. A silent one
     * is in here only when it was started on this phone or on its watch; the watch then keeps quiet until it is gone.
     */
    val mySos: MySos? = null,
    val nextDose: NextDose? = null,
)

@Serializable
data class Member(
    val memberId: String,
    val name: String,
    val colorIndex: Int = 0,
    val photoUrl: String? = null,
    val state: MemberState = MemberState.UNKNOWN,
    val placeName: String? = null,
    val since: String? = null,
    val lastSeenAt: String? = null,
    val battery: Battery? = null,
    val phone: String? = null,
    /** Their licence is over: Fambrella is off on their phone. Then [state] is `paused` or `sos`. */
    val off: Boolean = false,
)

@Serializable
enum class MemberState {
    @SerialName("ok") OK,
    @SerialName("low_battery") LOW_BATTERY,
    @SerialName("unreachable") UNREACHABLE,
    @SerialName("off") OFF,
    @SerialName("sos") SOS,
    @SerialName("hidden") HIDDEN,

    /** They have switched the protection off for a while. The wearer's own phone must say so here by itself. */
    @SerialName("paused") PAUSED,

    /** Never sent: stands for a state this version does not know. */
    @SerialName("unknown") UNKNOWN,
}

@Serializable
data class Battery(val pct: Int, val charging: Boolean = false)

@Serializable
data class Question(
    val checkinId: String,
    /** Null when nobody in particular asks: Fambrella has noticed that nothing has moved for a long time. */
    val fromMemberId: String? = null,
    val fromName: String = "",
    val askedAt: String,
    val okToken: String,
    val helpToken: String,
)

@Serializable
data class Sos(
    val sosId: String,
    val memberId: String,
    val name: String,
    val kind: SosKind = SosKind.SOS,
    val startedAt: String,
)

@Serializable
enum class SosKind {
    @SerialName("sos") SOS,
    @SerialName("silent") SILENT,
    @SerialName("crash") CRASH,
}

@Serializable
data class MySos(
    val sosId: String,
    val kind: SosKind = SosKind.SOS,
    val startedAt: String,
    val state: SosState = SosState.SENDING,
    val people: List<SosPerson> = emptyList(),
)

@Serializable
enum class SosState {
    /** The phone has it, the server does not know it yet. */
    @SerialName("sending") SENDING,

    /** The server has it and is telling the family. */
    @SerialName("sent") SENT,

    /** No internet: text messages went out instead. */
    @SerialName("sms") SMS,
}

@Serializable
data class SosPerson(val memberId: String? = null, val name: String, val state: Reach = Reach.UNREACHED)

/** How far the call for help got with one person. Later is better. */
@Serializable
enum class Reach {
    @SerialName("unreached") UNREACHED,
    @SerialName("sms") SMS,
    @SerialName("reached") REACHED,
    @SerialName("seen") SEEN,
    @SerialName("coming") COMING,
}

@Serializable
data class NextDose(val doseId: String, val title: String, val at: String, val takenToken: String)

// ---- watch to phone ----

/*
 * Added: `touchedAt` is when the wearer touched the glass for this, and stays the same when a message is sent again. It is
 * missing when nobody did, as with the `seenToken` of an alert that was on the screen. Only a touch counts as a sign of
 * life, and without one the phone does nothing with an [Ok] or with an answer that says that somebody is well.
 */

@Serializable
data class Refresh(val requestId: String)

@Serializable
data class Ok(val requestId: String, val touchedAt: String)

@Serializable
data class Ask(val requestId: String, val memberId: String, val touchedAt: String? = null)

@Serializable
data class Answer(val requestId: String, val token: String, val touchedAt: String? = null)

/** May arrive long after [at], when the phone was away, and more than once with the same [id]. */
@Serializable
data class SosStart(
    val requestId: String,
    val id: String,
    val kind: SosKind,
    val at: String,
    /**
     * Earlier SOS that the person has ended, although this phone has not confirmed it yet. End them first: otherwise the new
     * one would count as part of the old one, and end with it. Mostly missing.
     */
    val ended: List<String>? = null,
)

/** May arrive for an [id] the phone has never seen, or more than once. Both are fine: answer ok. */
@Serializable
data class SosEnd(val requestId: String, val id: String, val reason: EndReason)

@Serializable
enum class EndReason {
    @SerialName("safe") SAFE,
    @SerialName("mistake") MISTAKE,
}

@Serializable
data class SirenAnswer(val requestId: String, val token: String, val touchedAt: String)

/** [link] is a path of the app (`fambrella://member/<id>?family=<id>`). Added: or `tel:<number>`, which opens the dialler. */
@Serializable
data class Open(val requestId: String, val link: String, val touchedAt: String? = null)

// ---- phone to watch ----

/** [message] is in the wearer's language and fit to show. When it is null the watch uses its own words. */
@Serializable
data class Result(val requestId: String, val ok: Boolean, val message: String? = null)

@Serializable
data class AlertEnd(val tag: String)

/** The part of the envelope the watch reads. The phone forwards the whole one, unchanged. */
@Serializable
data class Envelope(
    val id: String,
    val type: String,
    val at: String,
    val expiresAt: String? = null,
    val memberId: String? = null,
    val priority: String? = null,
    val notify: Notify? = null,
    val data: JsonObject = JsonObject(emptyMap()),
) {
    val critical: Boolean get() = priority == "critical"

    inline fun <reified T> read(): T? =
        try {
            WatchLink.json.decodeFromJsonElement<T>(data)
        } catch (_: IllegalArgumentException) {
            null
        }

    companion object {
        const val SIREN_START = "siren.start" // SirenStartData
        const val SOS_START = "sos.start" // SosStartData
        const val SOS_END = "sos.end" // SosEndData
        const val CHECKIN_ASK = "checkin.ask" // CheckinAskData
        const val TIMER_DUE = "timer.due" // TimerDueData
    }
}

@Serializable
data class Notify(
    val title: String? = null,
    val body: String? = null,
    val tag: String? = null,
    val link: String? = null,
    /** `none` for news that must come without a sound and without a shake. */
    val sound: String? = null,
    val face: Face? = null,
    val actions: List<Action> = emptyList(),
)

/** A button the server has thought of. [token] belongs to `server`, [link] to `link`, [phone] to `dial`. */
@Serializable
data class Action(
    val id: String,
    val label: String,
    val kind: ActionKind = ActionKind.OTHER,
    val token: String? = null,
    val link: String? = null,
    val phone: String? = null,
    /** Set when the answer needs words. The watch leaves those to the phone. */
    val input: String? = null,
)

@Serializable
enum class ActionKind {
    @SerialName("server") SERVER,
    @SerialName("link") LINK,
    @SerialName("dial") DIAL,

    /** `snooze`, and whatever this version does not know. */
    @SerialName("other") OTHER,
}

@Serializable
data class Face(val name: String, val colorIndex: Int = 0, val photoUrl: String? = null)

@Serializable
data class SirenStartData(
    val sirenId: String,
    val fromName: String,
    val message: String? = null,
    val ringSec: Int = 60,
    val answerToken: String,
)

@Serializable
data class SosStartData(
    val sosId: String,
    val name: String,
    val phone: String? = null,
    val kind: SosKind = SosKind.SOS,
    /** The wearer is close by: the card must come without a sound and without a shake. */
    val quiet: Boolean = false,
    val place: String? = null,
    val startedAt: String? = null,
    /** The server rings up to three times for one alarm. A later time here is another call for help. */
    val alertedAt: String? = null,
    val comingToken: String? = null,
    val seenToken: String? = null,
)

@Serializable
data class SosEndData(
    val sosId: String,
    /** `safe` and `mistake`, `helped` from an admin, `expired` when nobody has ended it for twelve hours. */
    val reason: String? = null,
    val endedBy: String? = null,
)

@Serializable
data class CheckinAskData(
    val checkinId: String,
    val level: Int = 1,
    val okToken: String,
    val helpToken: String,
)

@Serializable
data class TimerDueData(
    val timerId: String,
    val okToken: String,
    val graceSec: Int = 120,
    /** The members who are told when nobody answers. */
    val people: List<String> = emptyList(),
)
