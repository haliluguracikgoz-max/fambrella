package online.fambrella.alert

import kotlin.test.assertTrue
import org.junit.Test

class AlertTypesTest {
    @Test
    fun `everything that must ring is taken over`() {
        assertTrue(AlertTypes.all.containsAll(listOf("siren.start", "siren.stop", "sos.start", "sos.end", "sos.reach")))
        assertTrue("checkin.ask" in AlertTypes.all && "timer.due" in AlertTypes.all)
    }
}
