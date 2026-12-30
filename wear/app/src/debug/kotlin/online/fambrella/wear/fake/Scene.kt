package online.fambrella.wear.fake

import online.fambrella.watchlink.Envelope
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.Summary
import online.fambrella.wear.core.Phone

/** What the pretended phone plays. The name in small letters is what `adb` asks for. */
enum class Scene(
    val about: String,
    val phone: Phone = Phone.CONNECTED,
    val summary: Samples.() -> Summary? = { fine },
    val alert: (Samples.() -> Envelope)? = null,
    /** How it answers: true for "done", false for "no", null for not at all. */
    val answers: Boolean? = true,
    /** It has no internet: it takes everything and says that it will be sent later. */
    val offline: Boolean = false,
) {
    REAL("The real phone, through the Data Layer"),
    FINE("Everyone is fine"),
    TROUBLE("Two phones are silent, a battery is low", summary = { trouble }),
    PAUSED("Mehmet has switched the protection off", summary = { paused }),
    MY_PAUSE("The wearer has switched it off", summary = { myPause }),
    QUESTION("Ayşe has asked “How are you?”", summary = { asking }),
    WONDERING("Fambrella itself has asked", summary = { wondering }),
    ALONE("Nobody else in the family yet", summary = { alone }),
    MEMBER_OFF("Mehmet’s licence is over", summary = { memberOff }),
    OFF("The wearer’s licence is over", summary = { off }),
    CLOSED("The same, and an SOS would reach nobody", summary = { closed }),

    SOS("Alert: Ayşe calls for help", summary = { ayseCalls() }, alert = { sos() }),
    CRASH("Alert: Ayşe may have been in a crash", summary = { ayseCalls(SosKind.CRASH) }, alert = { crash() }),
    SILENT_SOS("Alert: Ayşe’s silent SOS", summary = { ayseCalls(SosKind.SILENT) }, alert = { silentSos() }),
    SILENT_NEAR("Alert: the same, close by and without a sound", summary = { ayseCalls(SosKind.SILENT) }, alert = { silentSos(near = true) }),
    SAFE("Alert: Ayşe is safe again", alert = { safe() }),
    EXPIRED("Alert: Ayşe’s SOS has run out", summary = { ayseCalls() }, alert = { expired() }),
    ENDED("Alert: Mehmet has ended the wearer’s SOS", alert = { endedForMe() }),
    HELP("Alert: Nermin has answered “I need help”", alert = { help() }),
    UNANSWERED("Alert: Nermin has not answered for 20 minutes", alert = { unanswered() }),
    TIMER_OVER("Alert: Mehmet’s safety timer has run out", alert = { timerOver() }),
    SIREN("Alert: Mehmet’s siren", alert = { siren() }),
    CHECKIN("Alert: How are you?", summary = { asking }, alert = { checkin(1) }),
    CHECKIN_NOTE("Alert: the same with a few words", summary = { asking }, alert = { checkin(1, note = true) }),
    CHECKIN_LOUD("Alert: Are you OK?", summary = { asking }, alert = { checkin(2) }),
    CHECKIN_AUTO("Alert: Fambrella itself asks", summary = { wondering }, alert = { wondering() }),
    TIMER("Alert: the wearer’s safety timer has run out", alert = { timer() }),

    OLD("Connected, but the news is two hours old", summary = { old }),
    AWAY("Out of reach, with news from before", Phone.AWAY, { old }),
    AWAY_NEW("Out of reach, nothing heard yet", Phone.AWAY, { null }),
    NOTHING("Connected, nothing heard yet", summary = { null }, answers = null),
    NO_APP("Fambrella is missing on the phone", Phone.NO_APP, { null }),
    SIGNED_OUT("Nobody is signed in on the phone", summary = { signedOut }),
    OFFLINE("The phone has no internet, everything waits there", offline = true),
    MUTE("The phone never answers", answers = null),
    REFUSING("The phone always says no", answers = false),
}
