package online.fambrella.wear

import java.time.Instant
import online.fambrella.core.OwnSos
import online.fambrella.core.SummaryDose
import online.fambrella.core.SummaryMember
import online.fambrella.core.SummaryQuestion
import online.fambrella.core.SummarySos
import online.fambrella.core.bool
import online.fambrella.core.objects
import online.fambrella.core.text
import online.fambrella.core.toIso
import online.fambrella.watchlink.Battery
import online.fambrella.watchlink.Member
import online.fambrella.watchlink.MemberState
import online.fambrella.watchlink.MySos
import online.fambrella.watchlink.NextDose
import online.fambrella.watchlink.Question
import online.fambrella.watchlink.Reach
import online.fambrella.watchlink.Sos
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.SosPerson
import online.fambrella.watchlink.SosState
import online.fambrella.watchlink.Summary

/** What the phone knows at the moment. */
internal data class Facts(
    val lang: String,
    val emergencyNumber: String,
    /** The licence is over. There is no [family] then. */
    val off: Boolean,
    /** Whether an SOS would reach anybody. */
    val canCall: Boolean,
    /** Null when nobody is signed in, or in no family. */
    val family: online.fambrella.core.Summary?,
    /** When the server was last heard. */
    val heardAt: Instant,
    /** The protection of this phone is switched off. */
    val paused: Boolean,
    /** The SOS of this phone, also a silent one. */
    val own: OwnSos?,
)

/**
 * The data item `/summary` made of it. Everything the watch cannot do without is filled in, because it cannot read any
 * of it when one piece is missing. [health] is the build switch `FB_HEALTH`.
 */
internal fun Facts.forTheWatch(health: Boolean): Summary {
    val all = Summary(
        updatedAt = heardAt.toIso(),
        lang = lang,
        emergencyNumber = emergencyNumber,
        signedIn = family != null || off,
        off = off,
        alarms = canCall,
        // It goes on by text message after signing out, and the watch goes on showing it.
        mySos = own?.forTheWatch(),
    )
    val family = family ?: return all
    // A call would give away whoever asks for help in secret.
    val secret = family.sos.filter { SosKind.entries.called(it.kind) == SosKind.SILENT }.map { it.memberId }
    val off = family.raw.objects("members").filter { it.bool("off") == true }.map { it.text("memberId") }
    return all.copy(
        familyId = family.familyId,
        familyName = family.familyName,
        meId = family.meId,
        members = family.members.map { it.forTheWatch(isSecret = it.memberId in secret, isOff = it.memberId in off) } + listOfNotNull(family.meId?.takeIf { paused }?.let(::me)),
        // Nobody asks somebody whose protection is off, and the server cannot take back what is left from before.
        question = family.question?.takeIf { !paused }?.forTheWatch(heardAt),
        sos = family.sos.map { it.forTheWatch(heardAt) },
        nextDose = if (health) family.nextDose?.forTheWatch() else null,
    )
}

/** The server never names the wearer among the members. With the protection off the phone does, and the watch says so. */
private fun me(id: String) = Member(memberId = id, name = "", state = MemberState.PAUSED)

private fun SummaryMember.forTheWatch(isSecret: Boolean, isOff: Boolean) = Member(
    memberId = memberId,
    name = name,
    colorIndex = colorIndex,
    photoUrl = photoUrl,
    state = MemberState.entries.called(state) ?: MemberState.UNKNOWN,
    placeName = placeName,
    since = since?.toIso(),
    lastSeenAt = lastSeenAt?.toIso(),
    battery = battery?.let { Battery(it.pct, it.charging) },
    phone = phone.takeUnless { isSecret },
    off = isOff,
)

/** Without its tokens nobody could answer it. */
private fun SummaryQuestion.forTheWatch(fallback: Instant): Question? {
    return Question(
        checkinId = checkinId,
        fromMemberId = fromMemberId,
        fromName = fromName,
        askedAt = (askedAt ?: fallback).toIso(),
        okToken = okToken ?: return null,
        helpToken = helpToken ?: return null,
    )
}

/** An emergency is never left out because something about it is missing. */
private fun SummarySos.forTheWatch(fallback: Instant) = Sos(
    sosId = sosId,
    memberId = memberId.orEmpty(),
    name = name,
    kind = SosKind.entries.called(kind) ?: SosKind.SOS,
    startedAt = (startedAt ?: fallback).toIso(),
)

private fun SummaryDose.forTheWatch(): NextDose? {
    return NextDose(doseId, title, at?.toIso() ?: return null, takenToken ?: return null)
}

private fun OwnSos.forTheWatch() = MySos(
    sosId = id,
    kind = SosKind.entries.called(kind.id) ?: SosKind.SOS,
    startedAt = startedAt.toIso(),
    state = SosState.entries.called(stage.id) ?: SosState.SENDING,
    people = people.map { SosPerson(it.memberId, it.name, Reach.entries.called(it.reach.id) ?: Reach.UNREACHED) },
)

/** Both sides use the server's words for the same things. */
private fun <T : Enum<T>> List<T>.called(id: String): T? = find { it.name.equals(id, ignoreCase = true) }
