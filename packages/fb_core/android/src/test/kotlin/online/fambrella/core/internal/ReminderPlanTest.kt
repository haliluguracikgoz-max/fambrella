package online.fambrella.core.internal

import java.time.Duration
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import online.fambrella.core.Envelope
import online.fambrella.core.Priority
import online.fambrella.core.Reminder
import online.fambrella.core.internal.remind.Patience
import online.fambrella.core.internal.remind.ReminderPlan
import online.fambrella.core.parseJsonObject

class ReminderPlanTest {
    private val t0: Instant = Instant.parse("2026-12-30T08:00:00Z")
    private val plan = ReminderPlan()

    private fun at(min: Long): Instant = t0.plus(Duration.ofMinutes(min))

    private fun reminder(
        id: String,
        min: Long = 0,
        every: Int? = null,
        until: Long? = null,
        expires: Long = 240,
        tag: String = "dose:$id",
        kind: String = "dose",
        title: String = "Tansiyon ilacı",
    ): Reminder = Reminder.parse(
        parseJsonObject(
            """{"id":"$id","at":"${at(min)}","kind":"$kind","title":"$title","body":"1 tablet","channel":"meds","link":"/today",
                "tag":"$tag","sound":"soft","repeatEveryMin":$every,"repeatUntil":${until?.let { "\"${at(it)}\"" }},"expiresAt":"${at(expires)}",
                "actions":[{"id":"taken","label":"Aldım","kind":"server","token":"t-$id"}]}""",
        )!!,
    )!!

    /** Lets time go by minute by minute and returns when something rang. */
    private fun ringing(from: Long, to: Long): List<Pair<Long, String>> =
        (from..to).flatMap { min -> plan.due(at(min)).map { min to it.reminder.id } }

    @Test
    fun `rings at its time, repeats, and lies there silently afterwards`() {
        plan.replace(listOf(reminder("a", every = 10, until = 30)))
        assertEquals(at(0), plan.nextAt(at(-60)))
        assertEquals(listOf(0L, 10L, 20L, 30L), ringing(-5, 239).map { it.first })
        assertNull(plan.nextAt(at(31)))
        // Silent, but not over: the buttons still work.
        assertEquals(listOf("a"), plan.lying(at(200)).map { it.reminder.id })
        assertTrue(plan.lying(at(240)).isEmpty())
    }

    @Test
    fun `without an end to the repetition it goes on until it expires`() {
        plan.replace(listOf(reminder("a", every = 30, expires = 100)))
        assertEquals(listOf(0L, 30L, 60L, 90L), ringing(0, 200).map { it.first })
    }

    @Test
    fun `without repetition it rings once`() {
        plan.replace(listOf(reminder("a")))
        assertEquals(listOf(0L), ringing(0, 100).map { it.first })
    }

    @Test
    fun `an answer ends every reminder with the same tag`() {
        plan.replace(listOf(reminder("warn", 0, every = 5, tag = "timer:1"), reminder("due", 2, tag = "timer:1"), reminder("other", 2)))
        plan.due(at(0))
        assertEquals(setOf("warn", "due"), plan.done("warn").map(Reminder::id).toSet())
        assertEquals(listOf("other"), ringing(1, 60).map { it.second })
        assertTrue(plan.done("timer:1").isEmpty())
    }

    @Test
    fun `what was missed while the phone was off rings once, and what has expired does not`() {
        plan.replace(listOf(reminder("a", 0, every = 10, until = 30), reminder("b", 5, expires = 20)))
        assertEquals(listOf(25L to "a", 30L to "a"), ringing(25, 100))
    }

    @Test
    fun `repetitions keep to the planned minutes`() {
        plan.replace(listOf(reminder("a", 0, every = 10, until = 30)))
        assertEquals(1, plan.due(at(4)).size)
        assertEquals(at(10), plan.nextAt(at(4)))
        // Whoever was reminded very late is not reminded again a moment later.
        plan.replace(listOf(reminder("b", 0, every = 10, until = 60)))
        plan.due(at(8))
        assertEquals(at(20), plan.nextAt(at(8)))
    }

    @Test
    fun `later means once more after that time, even past the end`() {
        plan.replace(listOf(reminder("a", expires = 5, kind = "event")))
        plan.due(at(0))
        plan.snooze("a", at(10))
        assertEquals(listOf(10L), ringing(1, 60).map { it.first })
    }

    @Test
    fun `a dose put off until the next one is due does not ring beside it`() {
        // Twice a day. At 19:55 somebody puts off the one of the morning.
        plan.replace(listOf(reminder("morning", 0, expires = 720), reminder("evening", 720, expires = 1440)))
        plan.due(at(0))
        plan.snooze("morning", at(725))
        assertEquals(listOf(720L to "evening"), ringing(715, 1439))
        // With time enough it rings once more, as promised.
        plan.replace(listOf(reminder("noon", 1500, expires = 2000)))
        plan.due(at(1500))
        plan.snooze("noon", at(1510))
        assertEquals(listOf(1510L), ringing(1501, 1999).map { it.first })
    }

    @Test
    fun `put off over midnight it rings on the other side, once, and the next day stays as it is`() {
        // Due at 23:55, put off at 23:58 for ten minutes. The one of the next evening comes at 23:55 again.
        val lateEvening = 15 * 60 + 55L
        plan.replace(listOf(reminder("tonight", lateEvening, expires = lateEvening + 720), reminder("tomorrow", lateEvening + 1440)))
        plan.due(at(lateEvening))
        plan.snooze("tonight", at(lateEvening + 13))
        assertEquals(Instant.parse("2026-12-31T00:08:00Z"), plan.nextAt(at(lateEvening + 4)))
        assertEquals(
            listOf(lateEvening + 13 to "tonight", lateEvening + 1440 to "tomorrow"),
            ringing(lateEvening + 1, lateEvening + 1500),
        )
    }

    @Test
    fun `later after the answer rings again`() {
        plan.replace(listOf(reminder("a")))
        plan.due(at(0))
        plan.done("a")
        plan.snooze("a", at(10))
        assertEquals(at(10), plan.nextAt(at(1)))
    }

    @Test
    fun `it goes on after a restart where it was`() {
        val list = listOf(reminder("a", every = 10, until = 30), reminder("b", 1))
        plan.replace(list)
        plan.due(at(0))
        plan.done("b")
        val (saved, _) = plan.takeChanges()
        val after = ReminderPlan().apply {
            restore(saved)
            replace(list)
        }
        assertTrue(after.due(at(2)).isEmpty())
        assertEquals(at(10), after.nextAt(at(2)))
        assertEquals(listOf("a"), after.lying(at(2)).map { it.reminder.id })
    }

    @Test
    fun `when the server moves it, it starts over`() {
        plan.replace(listOf(reminder("a", 0)))
        plan.due(at(0))
        plan.done("a")
        plan.replace(listOf(reminder("a", 60)))
        assertEquals(at(60), plan.nextAt(at(1)))
    }

    @Test
    fun `what the server takes back disappears with its notification`() {
        plan.replace(listOf(reminder("a", every = 10), reminder("b", 30)))
        plan.due(at(0))
        plan.takeChanges()
        assertEquals(listOf("dose:a"), plan.replace(emptyList()))
        assertNull(plan.nextAt(at(1)))
        assertEquals(listOf("a"), plan.takeChanges().second)
    }

    @Test
    fun `when one of two medicines is taken, what lies there names the other one alone`() {
        plan.replace(listOf(reminder("a", every = 10, until = 30, title = "Tansiyon ilacı ve Antibiyotik"), reminder("b", 60)))
        val both = plan.due(at(0)).single()
        val rest = listOf(reminder("a", every = 10, until = 30, title = "Antibiyotik"), reminder("b", 60, title = "Magnezyum"))
        // The one that has not rung yet lies nowhere.
        val changed = plan.reworded(rest, at(3)).single()
        assertEquals("Antibiyotik", changed.reminder.title)
        assertEquals(ReminderPlan.envelope(both, at(0))!!.id, ReminderPlan.envelope(changed, at(3))!!.id)
        assertTrue(plan.replace(rest).isEmpty())
        // It goes on where it was, and there is nothing left to change.
        assertEquals(at(10), plan.nextAt(at(3)))
        assertTrue(plan.reworded(rest, at(3)).isEmpty())
    }

    @Test
    fun `what is answered, put off to another time or about to ring is not changed on the side`() {
        plan.replace(listOf(reminder("a"), reminder("b"), reminder("c", every = 10)))
        plan.due(at(0))
        plan.done("a")
        val other = listOf(reminder("a", title = "x"), reminder("b", 30, title = "x"), reminder("c", every = 10, title = "x"))
        assertTrue(plan.reworded(other, at(10)).isEmpty())
    }

    @Test
    fun `after a restart a dose of before waits for the server, and only a dose`() {
        plan.patience = Patience(since = at(60), until = at(63))
        plan.replace(listOf(reminder("dose"), reminder("event", kind = "event"), reminder("now", 61)))
        assertEquals(listOf(62L to "event", 62L to "now", 63L to "dose"), ringing(62, 100))
        // The server has spoken first.
        plan.replace(listOf(reminder("other", 5)))
        plan.patience = null
        assertEquals(listOf(62L to "other"), ringing(62, 100))
    }

    @Test
    fun `every ringing is an envelope of its own under the same tag`() {
        plan.replace(listOf(reminder("a", every = 10)))
        val first = ReminderPlan.envelope(plan.due(at(0)).single(), at(0))!!
        val second = ReminderPlan.envelope(plan.due(at(10)).single(), at(10))!!
        assertNotEquals(first.id, second.id)
        assertEquals("dose:a", second.tag)
        assertEquals("reminder.dose", first.type)
        assertEquals(Priority.High, first.priority)
        assertEquals("a", ReminderPlan.idOf(first))
        assertEquals(listOf("Aldım"), first.notify!!.actions.map { it.label })
    }

    @Test
    fun `later also works for a notification the server has sent`() {
        val e = Envelope.parse("""{"id":"e","type":"list.item","notify":{"title":"Süt al","tag":"list:1","channel":"lists"}}""")!!
        val again = assertNotNull(ReminderPlan.later(e, at(10)))
        assertEquals("list:1", again.tag)
        assertEquals("Süt al", again.title)
        // A dose the plan does not know any more was answered elsewhere, or its time is over.
        plan.replace(listOf(reminder("a")))
        assertNull(ReminderPlan.later(ReminderPlan.envelope(plan.due(at(0)).single(), at(0))!!, at(10)))
        plan.replace(listOf(again))
        assertEquals(listOf(10L), ringing(0, 100).map { it.first })
    }
}
