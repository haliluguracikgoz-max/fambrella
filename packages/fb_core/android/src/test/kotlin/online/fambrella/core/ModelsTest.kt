package online.fambrella.core

import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ModelsTest {
    @Test
    fun `a button can remind again without the server`() {
        val notify = Notify.parse(
            parseJsonObject(
                """{"title":"İlaç zamanı","actions":[
                    {"id":"later","label":"Ertele","kind":"snooze","minutes":15},
                    {"id":"soon","label":"Ertele","kind":"snooze"},
                    {"id":"x","label":"?","kind":"teleport"}]}""",
            )!!,
        )!!
        assertEquals(listOf(15, 10), notify.actions.map { (it as Action.Snooze).minutes })
    }

    @Test
    fun `taken on the watch ends the reminder of the phone, but not one the server does not take yet`() {
        fun dose(more: String) = SummaryDose.parse(
            parseJsonObject("""{"doseId":"d","title":"İlaç","at":"2026-12-30T18:00:00Z","takenToken":"yes"$more}""")!!,
        )!!
        val dose = dose(""","tag":"dose:m:1"""")
        val evening = Instant.parse("2026-12-30T15:00:00Z")
        assertEquals("dose:m:1", dose.endedBy("yes", evening))
        assertEquals("dose:m:1", dose.endedBy("yes", evening.plusSeconds(20_000)))
        assertNull(dose.endedBy("yes", evening.minusMillis(1)))
        assertNull(dose.endedBy("something else", evening))
        assertNull(dose("").endedBy("yes", evening))
    }

    @Test
    fun `a broken part of the configuration costs that part only`() {
        val config = DeviceConfig.parse(
            parseJsonObject(
                """{"version":7,"tracking":"?","geofences":[{"placeId":"p","lat":91,"lng":0},{"placeId":"q","lat":41,"lng":29}],
                    "sos":{"holdMs":"many","smsRecipients":[{"name":"Mehmet","phone":""},{"phone":"+90 555 000 00 01"}],
                           "silentSmsRecipients":[{"name":"Zeynep","phone":"+90 555 000 00 02"}]},
                    "healthCard":{"name":"Ayşe","allergies":["Penisilin",null,3],"contacts":[{"name":"Mehmet"}],"medicines":[{"name":"Ventolin"}]},
                    "reminders":[{"id":"1"},{"id":"2","at":"2026-12-30T09:00:00Z","title":"İlaç"}],
                    "summary":{"question":{"checkinId":"c","fromMemberId":null,"fromName":"Mehmet"}}}""",
            ),
        )!!
        assertEquals(false, config.tracking.enabled)
        assertEquals(listOf("q"), config.geofences.map(Geofence::placeId))
        assertEquals(2000, config.sos.holdMs)
        assertEquals(1, config.sos.smsRecipients.size)
        assertEquals("Zeynep", config.sos.silentSmsRecipients?.single()?.name)
        assertEquals(listOf("Penisilin", "3"), config.healthCard!!.allergies)
        assertTrue(config.healthCard!!.contacts.isEmpty())
        assertEquals(listOf("2"), config.reminders.map(Reminder::id))
        assertNull(config.summary!!.question!!.fromMemberId)
    }

    @Test
    fun `a configuration from before does not say who gets the text of a silent SOS`() {
        val config = DeviceConfig.parse(parseJsonObject("""{"version":1,"sos":{"smsRecipients":[]}}"""))!!
        assertNull(config.sos.silentSmsRecipients)
        assertTrue(config.sos.smsRecipients.isEmpty())
    }

    @Test
    fun `only a clear word of the server switches the phone off`() {
        fun read(more: String) = DeviceConfig.parse(parseJsonObject("""{"version":1$more}"""))!!.run { off to alarms }
        assertEquals(false to true, read(""))
        assertEquals(false to true, read(""","off":null,"alarms":"no""""))
        assertEquals(false to true, read(""","off":false,"alarms":false"""))
        assertEquals(true to true, read(""","off":true"""))
        assertEquals(true to false, read(""","off":true,"alarms":false"""))
    }

    @Test
    fun `something else is no configuration`() {
        assertNull(DeviceConfig.parse(parseJsonObject("""{"error":{"code":"internal"}}""")))
        assertNull(DeviceConfig.parse(null))
    }
}
