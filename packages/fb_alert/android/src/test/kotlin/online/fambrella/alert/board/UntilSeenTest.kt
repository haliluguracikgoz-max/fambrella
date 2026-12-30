package online.fambrella.alert.board

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest

/** A phone that rings without saying why, because Android has lost the notification. */
@OptIn(ExperimentalCoroutinesApi::class)
class UntilSeenTest {
    private var seen = false
    private var wanted = true
    private val shown = mutableListOf<Long>()

    private suspend fun TestScope.ring(onShown: () -> Unit = {}) = untilSeen({ seen }, { wanted }) {
        shown += currentTime
        onShown()
    }

    @Test fun `an alert that can be seen is shown only once, also when that takes a moment`() = runTest {
        launch {
            delay(4000)
            seen = true
        }
        ring()
        assertTrue(shown.isEmpty())
    }

    @Test fun `when Android has lost it, it is shown once more, and that is enough`() = runTest {
        ring { seen = true }
        assertEquals(listOf(5000L), shown)
    }

    @Test fun `Android may need several of them while it is starting`() = runTest {
        ring { seen = shown.size == 3 }
        assertEquals(listOf(5000L, 10_000L, 15_000L), shown)
    }

    @Test fun `a card that never comes does not make it go on for ever`() = runTest {
        ring()
        assertEquals(5, shown.size)
    }

    @Test fun `what was answered or cannot be heard is not shown again`() = runTest {
        launch {
            delay(7000)
            wanted = false
        }
        ring()
        assertEquals(listOf(5000L), shown)
    }

    @Test fun `on a locked phone a lit screen without the card is not enough`() {
        assertFalse(canBeSeen(isCardOpen = false, isLit = true, isLocked = true, mayFill = true))
        assertTrue(canBeSeen(isCardOpen = true, isLit = true, isLocked = true, mayFill = true))
        // Without the permission to fill the screen no card ever comes, and the notification is all there is.
        assertTrue(canBeSeen(isCardOpen = false, isLit = true, isLocked = true, mayFill = false))
        // Whoever uses the phone sees it come down from above.
        assertTrue(canBeSeen(isCardOpen = false, isLit = true, isLocked = false, mayFill = true))
        assertFalse(canBeSeen(isCardOpen = false, isLit = false, isLocked = true, mayFill = true))
    }
}
