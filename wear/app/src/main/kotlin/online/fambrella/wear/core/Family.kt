package online.fambrella.wear.core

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
    /** Fine or not: people whose state the wearer may know. */
    val known: Int,
) {
    val allFine: Boolean get() = known > 0 && attention.isEmpty()
}

private val trouble = listOf(MemberState.SOS, MemberState.UNREACHABLE, MemberState.OFF, MemberState.LOW_BATTERY)

fun Summary.familyStatus(): FamilyStatus {
    val others = members.filter { it.memberId != meId }
    val attention = others.filter { it.state in trouble }.sortedBy { trouble.indexOf(it.state) }
    return FamilyStatus(
        members = attention + (others - attention.toSet()),
        attention = attention,
        fine = others.count { it.state == MemberState.OK },
        known = others.count { it.state == MemberState.OK || it.state in trouble },
    )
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

/** When the data was true, or null while it is fresh. */
fun WatchState.staleSince(now: Long): Long? {
    val updated = summary?.updatedAt?.toMillis() ?: return null
    return updated.takeIf { phone == Phone.AWAY || phone == Phone.NO_APP || now - updated > STALE_AFTER }
}

/** "2 saattir" must not go on counting while nobody tells the watch whether it is still true. */
fun WatchState.knownUntil(now: Long): Long = staleSince(now) ?: now
