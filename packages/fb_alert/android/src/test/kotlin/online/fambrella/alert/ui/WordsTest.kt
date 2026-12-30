package online.fambrella.alert.ui

import kotlin.test.Test
import kotlin.test.assertEquals
import online.fambrella.alert.R
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class WordsTest {
    private val turkish = Glass("tr").context.resources
    private val arabic = Glass("ar").context.resources

    @Test fun `a name or a number inside a sentence of the other direction keeps its own`() {
        assertEquals("\u2068+90 555 000 00 01\u2069", arabic.isolated("+90 555 000 00 01"))
        assertEquals("\u2068Ayşe\u2069", arabic.isolated("Ayşe"))
        assertEquals("\u2068محمد\u2069", turkish.isolated("محمد"))
        assertEquals("مكالمة طوارئ \u2068112\u2069", arabic.words(R.string.fb_alert_emergency_call, "112"))
    }

    @Test fun `where everything runs in one direction nothing is added`() {
        assertEquals("Ayşe", turkish.isolated("Ayşe"))
        assertEquals("Acil çağrı 112", turkish.words(R.string.fb_alert_emergency_call, "112"))
    }
}
