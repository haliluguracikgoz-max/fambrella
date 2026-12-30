package online.fambrella.core.internal

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import online.fambrella.core.internal.notify.LockScreen

class LockScreenTest {
    private val memory = object : LockScreen.Memory {
        override var keepsAway = false
    }
    private val lockScreen get() = LockScreen(memory)

    @Test
    fun `a silent SOS changes nothing on the lock screen`() {
        lockScreen.onSos(silent = true, wasThere = true)
        assertFalse(lockScreen.keepsAway)
        lockScreen.onSos(silent = true, wasThere = false)
        assertTrue(lockScreen.keepsAway)
    }

    @Test
    fun `what a silent SOS has started stays away until the person opens the app`() {
        lockScreen.onSos(silent = true, wasThere = false)
        assertFalse(lockScreen.onPerson(silentSos = true))
        assertTrue(lockScreen.keepsAway)
        // The next one finds a notification that is there, but not on the lock screen.
        lockScreen.onSos(silent = true, wasThere = true)
        assertTrue(lockScreen.keepsAway)
        assertTrue(lockScreen.onPerson(silentSos = false))
        assertFalse(lockScreen.keepsAway)
        assertFalse(lockScreen.onPerson(silentSos = false))
    }

    @Test
    fun `a loud SOS has nothing to hide`() {
        lockScreen.onSos(silent = true, wasThere = false)
        lockScreen.onSos(silent = false, wasThere = false)
        assertFalse(lockScreen.keepsAway)
    }
}
