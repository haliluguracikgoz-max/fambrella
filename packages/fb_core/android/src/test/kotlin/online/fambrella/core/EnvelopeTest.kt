package online.fambrella.core

import kotlin.test.assertNotNull
import kotlin.test.assertNull
import org.junit.Test

class EnvelopeTest {
    @Test
    fun `provisional`() {
        assertNull(Envelope.parse("nonsense"))
        assertNotNull(Envelope.parse("""{"v":1,"id":"1","type":"something.new"}"""))
    }
}
