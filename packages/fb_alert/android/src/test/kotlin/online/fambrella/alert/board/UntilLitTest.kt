package online.fambrella.alert.board

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest

/** A phone that rings in the dark, because Android has lost the notification that should have lit it. */
@OptIn(ExperimentalCoroutinesApi::class)
class UntilLitTest {
    private var lit = false
    private var wanted = true
    private val shown = mutableListOf<Long>()

    private suspend fun TestScope.ring(onShown: () -> Unit = {}) = untilLit({ lit }, { wanted }) {
        shown += currentTime
        onShown()
    }

    @Test fun `an alert that lights the screen is shown only once, also when that takes a moment`() = runTest {
        launch {
            delay(4000)
            lit = true
        }
        ring()
        assertTrue(shown.isEmpty())
    }

    @Test fun `when Android has lost it, it is shown once more, and that is enough`() = runTest {
        ring { lit = true }
        assertEquals(listOf(5000L), shown)
    }

    @Test fun `Android may need several of them while it is starting`() = runTest {
        ring { lit = shown.size == 3 }
        assertEquals(listOf(5000L, 10_000L, 15_000L), shown)
    }

    @Test fun `a screen that never lights does not make it go on for ever`() = runTest {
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
}
