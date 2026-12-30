package online.fambrella.wear

import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import online.fambrella.core.OwnSos
import online.fambrella.core.Reach
import online.fambrella.core.SosKind
import online.fambrella.core.SosPerson
import online.fambrella.core.SosStage
import online.fambrella.watchlink.Battery
import online.fambrella.watchlink.Member
import online.fambrella.watchlink.MemberState
import online.fambrella.watchlink.MySos
import online.fambrella.watchlink.NextDose
import online.fambrella.watchlink.Question
import online.fambrella.watchlink.SosState
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.WatchLink
import org.junit.Test

class WatchSummaryTest {
    private fun facts(config: String = FakeCore.FAMILY, own: OwnSos? = null, paused: Boolean = false) =
        Facts("tr", "110", off = false, canCall = true, FakeCore.config(config).summary, START, paused, own)

    private fun family(summary: String) = """{ "version": 1, "summary": { "familyId": "f-1", "familyName": "F", "meId": "m-zeynep", $summary } }"""

    @Test
    fun `the watch gets the family as the server describes it`() {
        assertEquals(
            Summary(
                updatedAt = "2026-12-30T09:12:00.000Z", lang = "tr", emergencyNumber = "110", signedIn = true,
                familyId = "f-1", familyName = "Yıldız ailesi", meId = "m-zeynep",
                members = listOf(
                    Member(
                        "m-ayse", "Ayşe", 2, null, MemberState.OK, "Ev", "2026-12-30T07:05:00.000Z", "2026-12-30T09:09:20.000Z",
                        Battery(76), "+905550000001",
                    ),
                    Member("m-can", "Can", 6, null, MemberState.UNREACHABLE, null, null, "2026-12-30T08:20:00.000Z", null, null),
                ),
                question = Question("c-41", "m-ayse", "Ayşe", "2026-12-30T09:10:00.000Z", "tok-ok-41", "tok-help-41"),
                nextDose = NextDose("d-3", "Tansiyon ilacı", "2026-12-30T17:00:00.000Z", "tok-dose-3"),
            ),
            facts().forTheWatch(health = true),
        )
    }

    @Test
    fun `every state of a person has the same name on both sides`() {
        val states = listOf("ok", "low_battery", "unreachable", "off", "paused", "sos", "hidden", "something new")
        val members = states.joinToString { """{ "memberId": "$it", "name": "A", "state": "$it" }""" }
        assertEquals(
            listOf(
                MemberState.OK, MemberState.LOW_BATTERY, MemberState.UNREACHABLE, MemberState.OFF,
                MemberState.PAUSED, MemberState.SOS, MemberState.HIDDEN, MemberState.UNKNOWN,
            ),
            facts(family(""""members": [$members]""")).forTheWatch(health = true).members.map { it.state },
        )
    }

    @Test
    fun `the watch learns whose Fambrella is off and who has only stopped the protection`() {
        val members = """[{ "memberId": "a", "name": "A", "state": "paused", "off": true }, { "memberId": "b", "name": "B", "state": "paused", "off": false }, { "memberId": "c", "name": "C", "state": "paused" }]"""
        val summary = facts(family(""""members": $members"""), paused = true).forTheWatch(health = true)
        assertEquals(listOf("a" to true, "b" to false, "c" to false, "m-zeynep" to false), summary.members.map { it.memberId to it.off })
    }

    @Test
    fun `nobody is offered a call to somebody who asks for help in secret`() {
        val members = listOf("a", "b", "c").joinToString { """{ "memberId": "$it", "name": "A", "state": "sos", "phone": "+905550000001" }""" }
        val sos = """[{ "sosId": "s-1", "memberId": "a", "name": "A", "kind": "silent" }, { "sosId": "s-2", "memberId": "b", "name": "A", "kind": "sos" }]"""
        assertEquals(
            listOf(null, "+905550000001", "+905550000001"),
            facts(family(""""members": [$members], "sos": $sos""")).forTheWatch(health = true).members.map { it.phone },
        )
    }

    @Test
    fun `without the health part nothing says that there are medicines`() {
        assertNull(facts().forTheWatch(health = false).nextDose)
    }

    @Test
    fun `with the protection off the watch hears it from the phone, and nobody asks`() {
        val summary = facts(paused = true).forTheWatch(health = true)
        assertEquals(Member("m-zeynep", "", state = MemberState.PAUSED), summary.members.last())
        assertEquals(3, summary.members.size)
        assertNull(summary.question)
    }

    @Test
    fun `when the licence is over the watch hears just that, and whether an SOS reaches anybody`() {
        val own = OwnSos("s-7", SosKind.Sos, START, SosStage.Sent, emptyList())
        val off = Facts("tr", "110", off = true, canCall = true, family = null, heardAt = START, paused = false, own = own)
        assertEquals(
            """{"updatedAt":"2026-12-30T09:12:00.000Z","lang":"tr","emergencyNumber":"110","signedIn":true,"off":true,"alarms":true,"members":[],"sos":[]}""",
            WatchLink.encode(off.copy(own = null).forTheWatch(health = true)).decodeToString(),
        )
        assertEquals("s-7", off.forTheWatch(health = true).mySos?.sosId)
        // Then the core stands still as with the protection off, but nothing says so.
        val closed = off.copy(canCall = false, paused = true, own = null).forTheWatch(health = true)
        assertEquals(false, closed.alarms)
        assertEquals(emptyList(), closed.members)
    }

    @Test
    fun `an emergency is never left out, whatever is missing about it`() {
        val sos = facts(family(""""sos": [{ "sosId": "s-1", "name": "Ayşe", "kind": "something new" }]""")).forTheWatch(health = true).sos.single()
        assertEquals("s-1", sos.sosId)
        assertEquals(online.fambrella.watchlink.SosKind.SOS, sos.kind)
        assertEquals("2026-12-30T09:12:00.000Z", sos.startedAt)
    }

    @Test
    fun `a question nobody could answer is left out, and one from nobody in particular is not`() {
        fun question(more: String) =
            facts(family(""""question": { "checkinId": "c-1", "askedAt": "2026-12-30T09:10:00Z", "okToken": "a"$more }""")).forTheWatch(health = true).question
        assertNull(question(""))
        val question = assertNotNull(question(""", "helpToken": "b""""))
        assertNull(question.fromMemberId)
        assertEquals("", question.fromName)
    }

    @Test
    fun `the own SOS goes along with everybody it has reached`() {
        val own = OwnSos(
            "s-7", SosKind.Sos, Instant.parse("2026-12-30T09:11:00Z"), SosStage.Sent,
            listOf(SosPerson("m-ayse", "Ayşe", Reach.Coming), SosPerson(null, "Kemal", Reach.Sms)),
        )
        val expected = MySos(
            "s-7", online.fambrella.watchlink.SosKind.SOS, "2026-12-30T09:11:00.000Z", SosState.SENT,
            listOf(
                online.fambrella.watchlink.SosPerson("m-ayse", "Ayşe", online.fambrella.watchlink.Reach.COMING),
                online.fambrella.watchlink.SosPerson(null, "Kemal", online.fambrella.watchlink.Reach.SMS),
            ),
        )
        assertEquals(expected, facts(own = own).forTheWatch(health = true).mySos)
        // The watch has to know about a silent one, too: it keeps quiet as long as that runs.
        val silent = facts(own = own.copy(kind = SosKind.Silent)).forTheWatch(health = true).mySos
        assertEquals(online.fambrella.watchlink.SosKind.SILENT, silent?.kind)
    }

    @Test
    fun `every word for how an SOS is going is the same on both sides`() {
        assertEquals(SosStage.entries.map { it.id }, SosState.entries.map { it.name.lowercase() })
        assertEquals(Reach.entries.map { it.id }, online.fambrella.watchlink.Reach.entries.map { it.name.lowercase() })
        assertEquals(SosKind.entries.map { it.id }, online.fambrella.watchlink.SosKind.entries.map { it.name.lowercase() })
    }

    @Test
    fun `signed out the watch forgets the family but not an SOS that is still running`() {
        val nobody = Facts("tr", "112", off = false, canCall = true, family = null, heardAt = START, paused = true, own = null)
        assertEquals(
            """{"updatedAt":"2026-12-30T09:12:00.000Z","lang":"tr","emergencyNumber":"112","signedIn":false,"off":false,"alarms":true,"members":[],"sos":[]}""",
            WatchLink.encode(nobody.forTheWatch(health = true)).decodeToString(),
        )
        val own = OwnSos("s-7", SosKind.Sos, START, SosStage.Sms, emptyList())
        assertEquals("s-7", nobody.copy(own = own).forTheWatch(health = true).mySos?.sosId)
    }
}
