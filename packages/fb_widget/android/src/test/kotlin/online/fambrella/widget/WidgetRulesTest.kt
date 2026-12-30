package online.fambrella.widget

import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNull
import org.junit.Test

class WidgetRulesTest {
    private val now = Instant.parse("2026-12-30T09:00:00Z")

    @Test
    fun `age is counted in whole minutes and never negative`() {
        assertEquals(4, WidgetRules.ageMinutes(now.minusSeconds(299), now))
        assertEquals(0, WidgetRules.ageMinutes(now.plusSeconds(90), now))
        assertNull(WidgetRules.ageMinutes(null, now))
    }
}
