package online.fambrella.location

import kotlin.test.assertFalse
import kotlin.test.assertTrue
import online.fambrella.core.GuardState
import org.junit.Test

class LocationRulesTest {
    @Test
    fun `runs only when somebody may look and Android allows it`() {
        assertTrue(LocationRules.wanted(trackingEnabled = true, permission = GuardState.Ok))
        assertFalse(LocationRules.wanted(trackingEnabled = false, permission = GuardState.Ok))
        assertFalse(LocationRules.wanted(trackingEnabled = true, permission = GuardState.Missing))
        assertFalse(LocationRules.wanted(trackingEnabled = true, permission = GuardState.Unavailable))
    }
}
