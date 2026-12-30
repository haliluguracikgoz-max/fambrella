package online.fambrella.alert

import online.fambrella.core.DeviceConfig
import online.fambrella.core.parseJsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StandingTest {
    private fun config(rest: String = "") = DeviceConfig.parse(parseJsonObject("""{"version": 1$rest}"""))!!

    @Test fun `only the server can say that an SOS would reach nobody`() {
        assertEquals(Standing.Nobody, Standing.of(false, config()))
        assertEquals(Standing.On, Standing.of(true, null))
        assertEquals(Standing.On, Standing.of(true, config()))
        assertEquals(Standing.On, Standing.of(true, config(""", "alarms": "no idea"""")))
        // Without a licence an SOS still works, unless the server is set otherwise.
        assertEquals(Standing.On, Standing.of(true, config(""", "off": true, "alarms": true""")))
        assertEquals(Standing.Off, Standing.of(true, config(""", "off": true, "alarms": false""")))
    }

    @Test fun `without a licence nobody says that all is well`() {
        assertTrue(Standing.canSayOk(true, null))
        assertTrue(Standing.canSayOk(true, config()))
        assertFalse(Standing.canSayOk(false, config()))
        assertFalse(Standing.canSayOk(true, config(""", "off": true""")))
    }
}
