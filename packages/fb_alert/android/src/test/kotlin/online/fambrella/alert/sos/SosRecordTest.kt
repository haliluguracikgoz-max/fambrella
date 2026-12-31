package online.fambrella.alert.sos

import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import online.fambrella.alert.Moment
import online.fambrella.core.LocPoint
import online.fambrella.core.Reach
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.core.parseJsonObject

class SosRecordTest {
    private val at = Instant.parse("2026-12-30T18:41:00.123Z")
    private val began = Moment(3, 1000, at.toEpochMilli())

    private val full = SosRecord(
        id = "id-1", serverId = "id-0", kind = SosKind.Crash, askedAt = at, began = began, name = "Ayşe", note = "Asansörde \"kaldım\"",
        point = LocPoint(at = at, lat = 41.0422, lng = 29.0083, accuracy = 12f, source = "sos"),
        told = SosRecord.Told(SosKind.Crash, at, found = true, smsTo = listOf("0555 000 00 01"), at = began + 5),
        accepted = began + 300, refused = true, alone = true, cutOff = true,
        people = listOf(SosRecord.Person("m1", "Mehmet", null, Reach.Coming)), complete = true, quiet = setOf("5550000002"), near = listOf("m2"),
        sms = listOf(
            SosRecord.Sms("0555 000 00 01", "Zeynep", "m2", SosRecord.Sms.What.Loud, SosRecord.Sms.State.Delivered, began + 9000, tries = 2, parts = 3),
        ),
        ending = SosRecord.Ending(SosEnd.Mistake, at.plusSeconds(60), began + 60_000, confirmed = true, told = true),
    )

    @Test fun `everything comes back from the disk as it was`() {
        for (record in listOf(full, SosRecord(id = "x", kind = SosKind.Silent, askedAt = at, began = began))) {
            assertEquals(record, SosRecord.parse(parseJsonObject(record.toJson().toString())))
        }
    }

    @Test fun `what cannot be read costs only itself`() {
        val broken = parseJsonObject(
            """{"id":"x","kind":"flood","askedAt":"2026-12-30T18:41:00.123Z","began":{"boot":3,"elapsed":1000,"wall":5},
               "point":{"lat":500},"told":7,"people":[{"name":"?"},{"memberId":"m1","reach":"Dancing"}],"sms":[{}],"ending":{"reason":"safe"}}""",
        )
        val record = SosRecord.parse(broken)!!
        // Too much help is better than none.
        assertEquals(SosKind.Sos, record.kind)
        assertNull(record.point)
        assertNull(record.ending)
        assertEquals(listOf(Reach.Unreached), record.people.map { it.reach })
        assertEquals(emptyList(), record.sms)
        assertNull(SosRecord.parse(parseJsonObject("""{"id":"x"}""")))
        assertNull(SosRecord.parse(null))
    }
}
