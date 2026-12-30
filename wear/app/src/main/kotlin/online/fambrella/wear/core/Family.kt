package online.fambrella.wear.core

import online.fambrella.watchlink.Battery
import online.fambrella.watchlink.Member
import online.fambrella.watchlink.MemberState
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.toMillis

/** How the family is doing, in one glance. */
data class FamilyStatus(
    /** Everybody but the wearer. Trouble first, otherwise in the family's own order. */
    val members: List<Member>,
    /** Those among them who need attention, worst first. */
    val attention: List<Member>,
    val fine: Int,
    /** Out of so many: all whose state the wearer may know, and those of whom nobody knows it while their app is off. */
    val known: Int,
) {
    /** Nobody can say so while somebody has switched the protection off. */
    val allFine: Boolean get() = known > 0 && attention.isEmpty() && members.none { it.state == MemberState.PAUSED }
}

/** From here on it is worth a word, as on the phone. */
val Battery.isLow: Boolean get() = pct <= 15

private val trouble = listOf(MemberState.SOS, MemberState.UNREACHABLE, MemberState.OFF, MemberState.LOW_BATTERY)

fun Summary.familyStatus(): FamilyStatus {
    val others = members.filter { it.memberId != meId }
    val attention = others.filter { it.state in trouble }.sortedBy { trouble.indexOf(it.state) }
    return FamilyStatus(
        members = attention + (others - attention.toSet()),
        attention = attention,
        fine = others.count { it.state == MemberState.OK },
        known = others.count { it.state == MemberState.OK || it.state in trouble || it.state == MemberState.PAUSED },
    )
}

/** Somebody else needs help right now, as far as the family's data or an open alert knows. */
val WatchState.someoneInDanger: Boolean
    get() = concern?.let { it.kind != AlertKind.SOS_CLOSED } == true ||
        family?.run { members.any { it.memberId != meId && it.state == MemberState.SOS } } == true

/** 112 works in every country with a GSM network. */
val WatchState.emergencyNumber: String get() = summary?.emergencyNumber ?: "112"

/** What "Telefonda aç" opens where it is about nobody in particular. */
val WatchState.phonePage: String get() = if (off) "fambrella://licence" else "fambrella://home"

/** What to call somebody where the whole name does not fit: its first word, unless that could be two people. */
fun Summary.shortName(name: String): String {
    fun first(of: String) = of.trim().split(' ', '-').first()
    val short = first(name)
    return if (members.count { first(it.name) == short } > 1) name else short
}

/** A span of time as people say it: one number, one unit. */
data class Span(val unit: Unit, val count: Int) {
    enum class Unit { NOW, MINUTES, HOURS, DAYS }
}

fun span(from: Long, to: Long): Span {
    val minutes = ((to - from) / 60_000).coerceAtLeast(0)
    return when {
        minutes < 1 -> Span(Span.Unit.NOW, 0)
        minutes < 60 -> Span(Span.Unit.MINUTES, minutes.toInt())
        minutes < 48 * 60 -> Span(Span.Unit.HOURS, (minutes / 60).toInt())
        else -> Span(Span.Unit.DAYS, (minutes / (24 * 60)).toInt())
    }
}

/** From this age on, data counts as old and says so. */
const val STALE_AFTER = 15 * 60_000L

val WatchState.updatedAt: Long? get() = summary?.updatedAt?.toMillis()

/** When the data was true, or null while it is fresh. */
fun WatchState.staleSince(now: Long): Long? {
    val updated = updatedAt ?: return null
    return updated.takeIf { phone == Phone.AWAY || phone == Phone.NO_APP || now - updated > STALE_AFTER }
}

/** "2 saattir" must not go on counting while nobody tells the watch whether it is still true. */
fun WatchState.knownUntil(now: Long): Long = staleSince(now) ?: now
