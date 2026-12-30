package online.fambrella.wear.core

import kotlinx.serialization.Serializable
import online.fambrella.watchlink.EndReason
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
    /** Most urgent first. */
    val alerts: List<Alert> = emptyList(),
    val requests: List<Request> = emptyList(),
    val notice: Notice? = null,
    /** Check-ins answered on this watch that the summary may still ask about. */
    val answered: List<String> = emptyList(),
    /** Envelopes already dealt with, and the wearer's own emergencies that are over: old news may arrive late or twice. */
    val handled: List<String> = emptyList(),
) {
    val signedOut: Boolean get() = summary?.signedIn == false

    /** The family's data, or null when there is none to show. */
    val family: Summary? get() = summary?.takeIf { it.signedIn }

    val question: Question? get() = family?.question?.takeIf { it.checkinId !in answered }

    /** An emergency of the wearer that may be shown. A silent one never is. */
    val openEmergency: Emergency? get() = emergency?.takeIf { it.kind != SosKind.SILENT }

    val silentRunning: Boolean get() = emergency?.kind == SosKind.SILENT

    fun isBusy(match: (Ask) -> Boolean): Boolean = requests.any { match(it.ask) }
}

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
    /** An attempt is being made right now. */
    val inFlight: Boolean = false,
    /** At least one attempt left the watch: the phone may have it although it has not answered. */
    val left: Boolean = false,
    /** The phone has taken it over. */
    val accepted: Boolean = false,
    /** It has been in a summary. Once it is missing there, it is over. */
    val confirmed: Boolean = false,
    val state: SosState = SosState.SENDING,
    val people: List<SosPerson> = emptyList(),
    /** The phone said no. Empty when it gave no reason. */
    val refusal: String? = null,
    val tries: Int = 0,
    val nextTry: Long? = null,
)

/** "Güvendeyim", on its way to the phone. */
@Serializable
data class Ending(
    val id: String,
    val reason: EndReason,
    val requestId: String,
    /** It ends a silent SOS: say no more about it than about any other message. */
    val quiet: Boolean,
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
    val phone: String? = null,
    val link: String? = null,
    val yesToken: String? = null,
    val helpToken: String? = null,
    val seenToken: String? = null,
    /** The wearer has looked at it, and the family was told. */
    val seen: Boolean = false,
    /** Has been in a summary. Once it is missing there, it has been dealt with elsewhere. */
    val confirmed: Boolean = false,
    /** The wearer has said "Geliyorum". */
    val coming: Boolean = false,
    /** The last answer did not get through. */
    val problem: Problem? = null,
)

/** In the order of urgency. */
@Serializable
enum class AlertKind { SOS, SIREN, TIMER, CHECKIN_LOUD, CHECKIN, SOS_OVER }

@Serializable
data class Problem(val kind: NoticeKind, val message: String? = null)

/** A message on its way to the phone that waits for its answer. */
data class Request(val id: String, val ask: Ask, val deadline: Long)

/** What the wearer wants from the phone. */
sealed interface Ask {
    data object Refresh : Ask
    data object SayOk : Ask
    data class HowAreYou(val memberId: String) : Ask
    data class AnswerQuestion(val checkinId: String, val help: Boolean) : Ask
    data class AnswerAlert(val key: String, val help: Boolean) : Ask
    data class MarkSeen(val key: String) : Ask
    data class Open(val link: String) : Ask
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
