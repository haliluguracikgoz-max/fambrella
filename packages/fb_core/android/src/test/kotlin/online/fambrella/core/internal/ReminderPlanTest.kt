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
    ): Reminder = Reminder.parse(
        parseJsonObject(
            """{"id":"$id","at":"${at(min)}","kind":"$kind","title":"Tansiyon ilacı","body":"1 tablet","channel":"meds","link":"/today",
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
        plan.replace(listOf(reminder("a", expires = 5)))
        plan.due(at(0))
        plan.snooze("a", at(10))
        assertEquals(listOf(10L), ringing(1, 60).map { it.first })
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
        plan.replace(listOf(again))
        assertEquals(listOf(10L), ringing(0, 100).map { it.first })
    }
}
