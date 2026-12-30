package online.fambrella.wear.core

import online.fambrella.watchlink.Member
import online.fambrella.watchlink.MemberState
import online.fambrella.watchlink.Question
import online.fambrella.watchlink.SosKind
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

    @Test fun `nobody can say that all are fine while one has switched the protection off`() {
        val status = family(MemberState.OK, MemberState.PAUSED).familyStatus()
        assertFalse(status.allFine)
        assertTrue(status.attention.isEmpty())
        assertEquals(1, status.fine)
        assertEquals("one of two, not all of those one knows of", 2, status.known)
    }

    @Test fun `what a tap opens on the phone`() {
        assertEquals("fambrella://home", WatchState(summary = family(MemberState.OK)).phonePage)
        assertEquals("fambrella://home", WatchState(summary = Summary("2026-12-30T09:00:00Z", signedIn = false)).phonePage)
        val off = WatchState(summary = Summary("2026-12-30T09:00:00Z", emergencyNumber = "911", off = true))
        assertEquals("fambrella://licence", off.phonePage)
        assertEquals("911", off.emergencyNumber)
        assertEquals("112", WatchState().emergencyNumber)
    }

    @Test fun `a short name is the first word, unless that could be two people`() {
        val names = listOf("Büyükanneannem Nermin", "Maximilian-Alexander", "Can Ali", "Can Efe", "Ayşe")
        val family = Summary("2026-12-30T09:00:00Z", members = names.mapIndexed { i, name -> Member("m$i", name) })
        assertEquals(listOf("Büyükanneannem", "Maximilian", "Can Ali", "Can Efe", "Ayşe"), names.map(family::shortName))
    }

    @Test fun `the wearer hears when it is their own protection that is off`() {
        val summary = family(MemberState.OK)
        assertFalse(WatchState(summary = summary).paused)
        assertFalse(WatchState(summary = family(MemberState.PAUSED)).paused)
        assertTrue(WatchState(summary = summary.copy(members = listOf(Member("me", "Zeynep", state = MemberState.PAUSED)))).paused)
    }

    @Test fun `an open alert knows more than the family's data`() {
        fun alert(kind: AlertKind, about: String) = Alert("key", "e", kind, 0, 1, 0, memberId = about, name = "Can")
        val fine = WatchState(summary = family(MemberState.OK))
        assertNull(fine.concern)
        assertFalse(fine.someoneInDanger)
        for (kind in listOf(AlertKind.SOS, AlertKind.HELP)) assertTrue(fine.copy(alerts = listOf(alert(kind, "m0"))).someoneInDanger)
        val over = alert(AlertKind.SOS_CLOSED, "m0").copy(sosKind = SosKind.SOS)
        val closed = fine.copy(alerts = listOf(over))
        assertEquals("m0", closed.concern?.memberId)
        assertFalse("but nobody has said that they are safe", closed.someoneInDanger)
        for (kind in listOf(null, SosKind.SILENT)) {
            val secret = fine.copy(alerts = listOf(over.copy(sosKind = kind)))
            assertNull("it may have been a silent one, so not at a glance", secret.concern)
            assertEquals("m0", secret.worry?.memberId)
        }
        for (harmless in listOf(alert(AlertKind.SIREN, "m0"), alert(AlertKind.SOS_OVER, "m0"), alert(AlertKind.SOS_CLOSED, "me"))) {
            assertNull(fine.copy(alerts = listOf(harmless)).concern)
        }
        assertTrue(WatchState(summary = family(MemberState.SOS)).someoneInDanger)
    }

    @Test fun `a question may come from nobody in particular`() {
        assertEquals("Ayşe", Question("c", "m-ayse", "Ayşe", "2026-12-30T09:00:00Z", "a", "b").asker)
        assertNull(Question("c", askedAt = "2026-12-30T09:00:00Z", okToken = "a", helpToken = "b").asker)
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
