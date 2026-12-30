package online.fambrella.wear.core

import online.fambrella.watchlink.Member
import online.fambrella.watchlink.MemberState
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.toIso
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FamilyTest {
    private fun family(vararg states: MemberState) = Summary(
        updatedAt = "2026-12-30T09:00:00Z",
        meId = "me",
        members = listOf(Member("me", "Zeynep", state = MemberState.LOW_BATTERY)) +
            states.mapIndexed { i, state -> Member("m$i", "Kişi $i", state = state) },
    )

    @Test fun `the wearer is not in the list`() {
        val status = family(MemberState.OK, MemberState.OK).familyStatus()
        assertEquals(listOf("m0", "m1"), status.members.map { it.memberId })
        assertTrue(status.allFine)
        assertEquals(2, status.fine)
    }

    @Test fun `trouble comes first and the worst before the rest`() {
        val status = family(
            MemberState.OK, MemberState.LOW_BATTERY, MemberState.HIDDEN, MemberState.OFF, MemberState.SOS, MemberState.UNREACHABLE, MemberState.OK,
        ).familyStatus()
        assertEquals(listOf("m4", "m5", "m3", "m1", "m0", "m2", "m6"), status.members.map { it.memberId })
        assertEquals(4, status.attention.size)
        assertFalse(status.allFine)
        assertEquals(2, status.fine)
        assertEquals(6, status.known)
    }

    @Test fun `someone who shares nothing is neither fine nor in trouble`() {
        val status = family(MemberState.OK, MemberState.HIDDEN, MemberState.UNKNOWN).familyStatus()
        assertTrue(status.allFine)
        assertEquals(1, status.known)
        assertFalse(family(MemberState.HIDDEN).familyStatus().allFine)
        assertFalse(family().familyStatus().allFine)
    }

    @Test fun `a span has one number and one unit`() {
        val minute = 60_000L
        assertEquals(Span(Span.Unit.NOW, 0), span(0, 59_999))
        assertEquals(Span(Span.Unit.NOW, 0), span(5_000, 0)) // clocks differ a little
        assertEquals(Span(Span.Unit.MINUTES, 1), span(0, minute))
        assertEquals(Span(Span.Unit.MINUTES, 59), span(0, 60 * minute - 1))
        assertEquals(Span(Span.Unit.HOURS, 1), span(0, 60 * minute))
        assertEquals(Span(Span.Unit.HOURS, 47), span(0, 48 * 60 * minute - 1))
        assertEquals(Span(Span.Unit.DAYS, 2), span(0, 48 * 60 * minute))
    }

    @Test fun `old data says so and stops counting`() {
        val updated = 1_798_621_860_000L
        val summary = family().copy(updatedAt = updated.toIso())
        val connected = WatchState(phone = Phone.CONNECTED, summary = summary)
        assertNull(connected.staleSince(updated + STALE_AFTER))
        assertEquals(updated, connected.staleSince(updated + STALE_AFTER + 1))
        assertEquals(updated + 1000, connected.knownUntil(updated + 1000))
        val away = connected.copy(phone = Phone.AWAY)
        assertEquals(updated, away.staleSince(updated + 1000))
        assertEquals(updated, away.knownUntil(updated + 3_600_000))
    }
}
