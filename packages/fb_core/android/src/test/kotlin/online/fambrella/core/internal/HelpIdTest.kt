package online.fambrella.core.internal

import kotlin.test.Test
import kotlin.test.assertEquals
import online.fambrella.core.internal.queue.sosIdOfHelp

class HelpIdTest {
    /** The server computes the same ids and has the same test. */
    @Test
    fun `the SOS of a call for help has the id the server expects`() {
        assertEquals("708c72d2-29aa-8f73-bd5a-0bb46451b1d9", sosIdOfHelp("help-checkin-1"))
        assertEquals("82169f14-3095-86d6-89cb-2c5ba71b35f7", sosIdOfHelp("abc.def_GHI-123"))
    }
}
