package online.fambrella.watchlink

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.serializer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Reads the examples in wear/PROTOCOL.md, so that the page and WatchLink.kt cannot drift apart. */
class ProtocolTest {
    private val page = File("../PROTOCOL.md").readText()

    /** The examples below the heading of a path, in order. */
    private fun examples(path: String): List<String> {
        val chapter = page.substringAfter("\n### `$path`", "").substringBefore("\n### ").substringBefore("\n## ")
        assertTrue("PROTOCOL.md has no chapter for $path", chapter.isNotBlank())
        return Regex("```json\\n(.*?)```", RegexOption.DOT_MATCHES_ALL).findAll(chapter).map { it.groupValues[1] }.toList()
    }

    /** Knows every field of the example and loses none of them. */
    private inline fun <reified T> assertSame(example: String): T {
        val strict = Json(WatchLink.json) { ignoreUnknownKeys = false; coerceInputValues = false }
        val read = strict.decodeFromString(serializer<T>(), example)
        assertEquals(strict.parseToJsonElement(example).bare(), strict.encodeToJsonElement(serializer<T>(), read).bare())
        return read
    }

    /** Null and "not there" mean the same. */
    private fun JsonElement.bare(): JsonElement = when (this) {
        is JsonObject -> JsonObject(filterValues { it != JsonNull }.mapValues { it.value.bare() })
        is JsonArray -> JsonArray(map { it.bare() })
        else -> this
    }

    @Test fun `messages from the watch`() {
        assertSame<Refresh>(examples(WatchLink.REFRESH).single())
        assertSame<Ok>(examples(WatchLink.OK).single())
        assertSame<Ask>(examples(WatchLink.ASK).single())
        assertSame<Answer>(examples(WatchLink.ANSWER).single())
        assertSame<SosStart>(examples(WatchLink.SOS_START).single())
        assertSame<SosEnd>(examples(WatchLink.SOS_END).single())
        assertSame<SirenAnswer>(examples(WatchLink.SIREN_ANSWER).single())
        assertSame<Open>(examples(WatchLink.OPEN).single())
    }

    @Test fun `messages from the phone`() {
        assertSame<Result>(examples(WatchLink.RESULT).single())
        assertSame<AlertEnd>(examples(WatchLink.ALERT_END).single())
    }

    @Test fun `the summary`() {
        val summary = assertSame<Summary>(examples(WatchLink.SUMMARY).single())
        assertEquals(listOf(MemberState.OK, MemberState.UNREACHABLE, MemberState.PAUSED), summary.members.map { it.state })
        assertEquals(listOf(false, false, true), summary.members.map { it.off })
        assertEquals(listOf(Reach.COMING, Reach.SEEN, Reach.SMS), summary.mySos?.people?.map { it.state })
        assertEquals("m-ayse", summary.question?.fromMemberId)
        assertTrue(summary.signedIn)
    }

    @Test fun `every alert can be read`() {
        val alerts = examples(WatchLink.ALERT).map { example ->
            WatchLink.decode<Envelope>(example.encodeToByteArray()).also { assertNotNull(example, it) }!!
        }
        assertEquals(
            listOf(
                Envelope.SIREN_START, Envelope.SOS_START, Envelope.SOS_START, Envelope.SOS_END,
                Envelope.CHECKIN_ASK, Envelope.TIMER_DUE, "checkin.unanswered",
            ),
            alerts.map { it.type },
        )
        val siren = alerts[0].read<SirenStartData>()!!
        assertEquals("tok-siren-12", siren.answerToken)
        assertEquals("Mehmet", alerts[0].notify?.face?.name)
        val sos = alerts[1].read<SosStartData>()!!
        assertEquals(SosKind.SOS, sos.kind)
        assertEquals("tok-seen-9", sos.seenToken)
        assertEquals("Evden 1,2 km", sos.place)
        assertEquals("2026-12-30T09:20:01Z", sos.alertedAt)
        val silent = alerts[2].read<SosStartData>()!!
        assertEquals(SosKind.SILENT, silent.kind)
        assertTrue(silent.quiet)
        assertNull(silent.phone)
        assertEquals("none", alerts[2].notify?.sound)
        val over = alerts[3].read<SosEndData>()!!
        assertEquals("safe", over.reason)
        assertEquals("m-ayse", over.endedBy)
        assertEquals(1, alerts[4].read<CheckinAskData>()?.level)
        val timer = alerts[5].read<TimerDueData>()!!
        assertEquals(120, timer.graceSec)
        assertEquals(listOf("m-mehmet", "m-ayse"), timer.people)
        assertTrue(alerts[6].critical)
        assertEquals(listOf(ActionKind.DIAL, ActionKind.SERVER), alerts[6].notify?.actions?.map { it.kind })
    }

    @Test fun `a lost call for help has the same id on every side`() {
        assertEquals("708c72d2-29aa-8f73-bd5a-0bb46451b1d9", helpSosId("help-checkin-1"))
    }

    @Test fun `signed out is short`() {
        val summary = WatchLink.decode<Summary>("""{"updatedAt":"2026-12-30T09:12:00Z","lang":"tr","signedIn":false}""".encodeToByteArray())
        assertEquals(false, summary?.signedIn)
        assertEquals("112", summary?.emergencyNumber)
    }

    @Test fun `the contract without the additions is enough`() {
        val summary = WatchLink.decode<Summary>(
            """{"updatedAt":"2026-12-30T09:12:00Z","familyId":"f","familyName":"Y","meId":"me","members":[],"question":null,"sos":[],"nextDose":null,"lang":"tr","emergencyNumber":"112"}""".encodeToByteArray(),
        )
        assertEquals(true, summary?.signedIn)
        assertNull(summary?.mySos)
    }

    @Test fun `a newer phone may say more`() {
        val member = """{"memberId":"m","name":"Can","state":"asleep","battery":null,"shoeSize":43}"""
        val summary = WatchLink.decode<Summary>("""{"updatedAt":"2026-12-30T09:12:00Z","members":[$member]}""".encodeToByteArray())
        assertEquals(MemberState.UNKNOWN, summary?.members?.single()?.state)
    }

    @Test fun `broken input is no input`() {
        assertNull(WatchLink.decode<Summary>("".encodeToByteArray()))
        assertNull(WatchLink.decode<Summary>("{}".encodeToByteArray()))
        assertNull(WatchLink.decode<Result>("[1,2".encodeToByteArray()))
        assertNull(WatchLink.decode<Envelope>(byteArrayOf(-1, 0, 7)))
        assertNull("yesterday".toMillis())
    }

    @Test fun `times travel in UTC`() {
        assertEquals("2026-12-30T09:11:00Z", 1_798_621_860_000L.toIso())
        assertEquals(1_798_621_860_000L, "2026-12-30T12:11:00+03:00".toMillis())
    }
}
