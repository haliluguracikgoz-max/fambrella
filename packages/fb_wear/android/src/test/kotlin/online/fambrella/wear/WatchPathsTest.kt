package online.fambrella.wear

import kotlin.test.assertTrue
import org.junit.Test

class WatchPathsTest {
    @Test
    fun `emergencies reach the wrist`() {
        assertTrue(WatchPaths.forwarded.containsAll(listOf("siren.start", "sos.start", "sos.end")))
    }
}
