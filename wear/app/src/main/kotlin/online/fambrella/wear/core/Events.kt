package online.fambrella.wear.core

import online.fambrella.watchlink.EndReason
import online.fambrella.watchlink.Envelope
import online.fambrella.watchlink.Result
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.Summary

/** Everything that can happen. */
sealed interface Event {
    // the phone
    data class PhoneChanged(val phone: Phone) : Event
    data class SummaryArrived(val summary: Summary) : Event

    /** The phone has taken its data back: Fambrella was removed there. */
    data object SummaryGone : Event
    data class ResultArrived(val result: Result) : Event
    data class AlertArrived(val envelope: Envelope) : Event
    data class AlertEnded(val tag: String) : Event

    /** The attempt to send ended: the message left the watch, or no phone was there to take it. */
    data class Sent(val requestId: String, val left: Boolean) : Event

    /** Time has passed. */
    data object Tick : Event

    /** Fresh data, please. The watch asks for it by itself. */
    data object Refresh : Event

    // the wearer: every one of these is a touch or a button, and the phone may take most of them for a sign of life
    data object SayOk : Event
    data class AskHowAreYou(val memberId: String) : Event
    data class AnswerQuestion(val help: Boolean) : Event
    data class AnswerAlert(val key: String, val help: Boolean = false, val action: String? = null) : Event

    /** The wearer has touched the alert, so it has certainly been noticed. Or a sleeve has: it is no sign of life. */
    data class AlertSeen(val key: String) : Event

    /** Its notification was swiped away. That is no answer, and no proof that it was read: sleeves swipe too. */
    data class AlertPutAway(val key: String) : Event
    data class CloseAlert(val key: String) : Event
    data class Open(val link: String) : Event
    data class StartSos(val kind: SosKind) : Event
    data class EndSos(val reason: EndReason) : Event
    data object NoticeRead : Event
}

/** What the platform has to do after an event. */
sealed interface Effect {
    data class Send(val requestId: String, val path: String, val json: String) : Effect
    data class Buzz(val feel: Feel) : Effect
}

enum class Feel {
    /** It worked. */
    DONE,

    /** It did not. */
    FAILED,

    /** The SOS is on its way. */
    SOS_STARTED,

    /** Somebody saw the SOS or is coming. */
    GOOD_NEWS,
}

data class Step(val state: WatchState, val effects: List<Effect> = emptyList())
