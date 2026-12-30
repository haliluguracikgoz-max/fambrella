package online.fambrella.wear.core

import kotlinx.serialization.Serializable
import online.fambrella.watchlink.Action
import online.fambrella.watchlink.EndReason
import online.fambrella.watchlink.MemberState
import online.fambrella.watchlink.Question
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.SosPerson
import online.fambrella.watchlink.SosState
import online.fambrella.watchlink.Summary

/** Everything the watch knows. The screens, the tile, the complication and the alerts are views of this. */
data class WatchState(
    val phone: Phone = Phone.CHECKING,
    val summary: Summary? = null,
    val emergency: Emergency? = null,
    val endings: List<Ending> = emptyList(),
    /** In the order of [urgency]. */
    val alerts: List<Alert> = emptyList(),
    val requests: List<Request> = emptyList(),
    val notice: Notice? = null,
    /** Check-ins answered on this watch that the summary may still ask about. */
    val answered: List<String> = emptyList(),
    /** Envelopes already dealt with, and emergencies that are over: old news may arrive late or twice. */
    val handled: List<String> = emptyList(),
) {
    val signedOut: Boolean get() = summary?.signedIn == false

    /** The family's data, or null when there is none to show. */
    val family: Summary? get() = summary?.takeIf { it.signedIn }

    /** Whoever calls for help is asked nothing: an "İyiyim" would be taken for the all-clear. */
    val question: Question? get() = family?.question?.takeIf { it.checkinId !in answered && openEmergency == null }

    /** The wearer has switched the protection off. */
    val paused: Boolean get() = family?.run { members.any { it.memberId == meId && it.state == MemberState.PAUSED } } == true

    /** An emergency of the wearer that may be shown. A silent one never is. */
    val openEmergency: Emergency? get() = emergency?.takeIf { it.kind != SosKind.SILENT }

    val silentRunning: Boolean get() = emergency?.kind == SosKind.SILENT

    /** Those who have called for help in secret, as far as this watch knows. No call may reach them, and no question. */
    val hiding: Set<String>
        get() = family?.sos.orEmpty().filter { it.kind == SosKind.SILENT }.map { it.memberId }.toSet() +
            alerts.filter { it.silent && it.kind != AlertKind.SOS_OVER }.mapNotNull { it.memberId }

    /** An open alert about somebody else. The family's data may still call them fine: it knows less, or knows it later. */
    val concern: Alert? get() = alerts.firstOrNull { it.kind in CONCERNS && it.memberId != family?.meId }

    /** What shakes the wrist at this moment. Of several alerts the most urgent one sets the rhythm. */
    fun ringing(now: Long): Alert? = alerts.firstOrNull { it.buzzUntil > now }

    fun isBusy(match: (Ask) -> Boolean): Boolean = requests.any { match(it.ask) }
}

private val CONCERNS = setOf(AlertKind.SOS, AlertKind.HELP, AlertKind.SOS_CLOSED)

/** Who asks, or null when the question comes from nobody in particular. */
val Question.asker: String? get() = fromName.takeIf { fromMemberId != null }

enum class Phone {
    /** Not known yet: the app has just started. */
    CHECKING,
    CONNECTED,

    /** Out of reach or switched off. */
    AWAY,

    /** Connected, but Fambrella is not installed there. */
    NO_APP,
}

/** An SOS of the wearer, from the moment it was asked for until it is over. Survives a restart of the watch. */
@Serializable
data class Emergency(
    val id: String,
    val kind: SosKind,
    val startedAt: Long,
    /** The same for every attempt, so that an answer to any of them counts. */
    val requestId: String,
    /** So many attempts are being made right now. */
    val inFlight: Int = 0,
    /** At least one attempt left the watch: the phone may have it although it has not answered. */
    val left: Boolean = false,
    /** When the phone took it over. */
    val acceptedAt: Long? = null,
    /** It has been in a summary since. Once it is missing there, it is over. */
    val confirmed: Boolean = false,
    val state: SosState = SosState.SENDING,
    val people: List<SosPerson> = emptyList(),
    /** The phone said no. Empty when it gave no reason. */
    val refusal: String? = null,
    val tries: Int = 0,
    val nextTry: Long? = null,
) {
    val accepted: Boolean get() = acceptedAt != null
}

/** "Güvendeyim", on its way to the phone. */
@Serializable
data class Ending(
    val id: String,
    val reason: EndReason,
    val requestId: String,
    val at: Long,
    val tries: Int = 0,
    val nextTry: Long,
)

enum class SosStage { WAITING_FOR_PHONE, NO_ANSWER, SENDING, SENT, SMS, REFUSED }

fun Emergency.stage(phone: Phone): SosStage =
    when {
        accepted ->
            when (state) {
                SosState.SENDING -> SosStage.SENDING
                SosState.SENT -> SosStage.SENT
                SosState.SMS -> SosStage.SMS
            }
        refusal != null -> SosStage.REFUSED
        phone == Phone.AWAY || phone == Phone.NO_APP -> SosStage.WAITING_FOR_PHONE
        tries > 2 -> SosStage.NO_ANSWER
        else -> SosStage.SENDING
    }

/** Something that wants attention now, shown over everything else. */
@Serializable
data class Alert(
    /** The tag of the phone's notification; `/alert/end` names it. */
    val key: String,
    val envelopeId: String,
    val kind: AlertKind,
    val at: Long,
    val until: Long,
    val buzzUntil: Long,
    val memberId: String? = null,
    val name: String? = null,
    val colorIndex: Int = 0,
    /** Ready texts in the wearer's language. The watch has its own words when they are missing. */
    val title: String? = null,
    val body: String? = null,
    /** Check-in or SOS this is about. */
    val subject: String? = null,
    val sosKind: SosKind? = null,
    /** When the server gave this alarm. It rings again for the same one, but an answer to it does not count for a later one. */
    val alarm: String? = null,
    /** Without a sound and without a shake: the wearer is close to somebody who hides. */
    val quiet: Boolean = false,
    val place: String? = null,
    val phone: String? = null,
    val link: String? = null,
    /** The wearer's own safety timer: until then nobody else hears of it. Null once that is over, and for everything else. */
    val due: Long? = null,
    /** The names of those who are told when it gets no answer. */
    val people: List<String> = emptyList(),
    /** Buttons the server has thought of, only those that work on a watch. */
    val actions: List<Action> = emptyList(),
    val yesToken: String? = null,
    val helpToken: String? = null,
    val seenToken: String? = null,
    /** The wearer has looked at it, and the family was told. */
    val seen: Boolean = false,
    /**
     * Has been in a summary. Once it is missing there, it has been dealt with elsewhere. With [AlertKind.SOS_CLOSED] it
     * means that this is all the watch knows: the SOS is gone from the summary, and nobody has said how it ended.
     */
    val confirmed: Boolean = false,
    /** The wearer has said "Geliyorum". */
    val coming: Boolean = false,
    /** The last answer did not get through. */
    val problem: Problem? = null,
) {
    val silent: Boolean get() = sosKind == SosKind.SILENT
}

/** In the order of urgency. */
@Serializable
enum class AlertKind {
    SOS,

    /** Somebody needs help in another way: "Yardım lazım", a safety timer that ran out, or whatever else is critical. */
    HELP,

    /** The wearer's own safety timer. */
    TIMER,
    SIREN,
    CHECKIN_LOUD,

    /** An SOS has been closed, but not by the person: nobody knows yet how they are. */
    SOS_CLOSED,
    CHECKIN,

    /** An SOS is over, and the person has said so. */
    SOS_OVER,
}

/** The most urgent first, and of two alike the newer one. Whom the wearer is already on the way to comes last. */
val urgency: Comparator<Alert> = compareBy<Alert> { it.coming && it.kind == AlertKind.SOS }.thenBy { it.kind }.thenByDescending { it.at }

/** Whether this one may take the glass from [shown]. Nothing pushes aside somebody more urgent who still waits for an answer. */
fun Alert.mayCover(shown: Alert?): Boolean = shown == null || urgency.compare(this, shown) <= 0

@Serializable
data class Problem(val kind: NoticeKind, val message: String? = null)

/** A message on its way to the phone that waits for its answer. */
@Serializable
data class Request(
    val id: String,
    val ask: Ask,
    val deadline: Long,
    /** The token of a "Yardım lazım". It must not get lost, not even with the app: without an answer it becomes an SOS. */
    val help: String? = null,
    /** The question that was open when the wearer said "İyiyim" to everybody. One that came later is not answered by it. */
    val question: String? = null,
)

/** What the wearer wants from the phone. */
@Serializable
sealed interface Ask {
    @Serializable data object Refresh : Ask
    @Serializable data object SayOk : Ask
    @Serializable data class HowAreYou(val memberId: String) : Ask
    @Serializable data class AnswerQuestion(val checkinId: String, val help: Boolean) : Ask
    /** [action]: one of the server's own buttons. */
    @Serializable data class AnswerAlert(val key: String, val help: Boolean = false, val action: String? = null) : Ask
    @Serializable data class MarkSeen(val key: String) : Ask
    @Serializable data class Open(val link: String) : Ask
}

/** A short word about what has just happened. */
data class Notice(val kind: NoticeKind, val at: Long, val message: String? = null) {
    val good: Boolean get() = kind < NoticeKind.NO_PHONE
}

@Serializable
enum class NoticeKind {
    OK_SENT, ASKED, HELP_SENT, ANSWERED, COMING, OPENED, CALL_READY, SOS_OVER, SOS_DROPPED,

    // from here on: it did not work
    NO_PHONE, NO_ANSWER, FAILED,
}
