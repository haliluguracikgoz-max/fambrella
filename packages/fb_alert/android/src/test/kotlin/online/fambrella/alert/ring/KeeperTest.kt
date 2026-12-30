package online.fambrella.alert.ring

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class KeeperTest {
    private class Volume(override val id: String, var value: Int, var locked: Boolean = false) : Knob {
        override fun get() = value
        override fun set(value: Int) {
            check(!locked)
            this.value = value
        }
    }

    private class Disk : Notes {
        var notes = emptyMap<String, Int>()
        override fun read() = notes
        override fun write(notes: Map<String, Int>) {
            this.notes = notes
        }
    }

    private val disk = Disk()
    private val alarm = Volume("alarm", 3)
    private val ringer = Volume("ringer", 2)
    private fun process() = Keeper(listOf(alarm, ringer), disk)

    @Test fun `the volume from before comes back`() {
        val keeper = process()
        assertTrue(keeper.turn("alarm", 15))
        assertEquals(15, alarm.value)
        keeper.putBack("alarm")
        assertEquals(3, alarm.value)
        assertEquals(emptySet(), keeper.turned)
    }

    @Test fun `a second alert while the first still rings does not take the loud volume for the old one`() {
        val keeper = process()
        keeper.turn("alarm", 15)
        keeper.turn("alarm", 14)
        keeper.turn("alarm", 15)
        keeper.putBack("alarm")
        assertEquals(3, alarm.value)
    }

    @Test fun `it also comes back when the process has died in between`() {
        process().turn("alarm", 15)
        val next = process()
        assertEquals(setOf("alarm"), next.turned)
        next.putBack("alarm")
        assertEquals(3, alarm.value)
    }

    @Test fun `it is written down before the volume is touched`() {
        val broken = object : Knob {
            override val id = "alarm"
            override fun get() = 3
            override fun set(value: Int) = assertEquals(mapOf("alarm" to 3), disk.notes)
        }
        assertTrue(Keeper(listOf(broken), disk).turn("alarm", 15))
    }

    @Test fun `what could not be turned is not put back either`() {
        alarm.locked = true
        val keeper = process()
        assertFalse(keeper.turn("alarm", 15))
        assertEquals(emptySet(), keeper.turned)
    }

    @Test fun `what could not be put back is tried again next time`() {
        val keeper = process()
        keeper.turn("alarm", 15)
        alarm.locked = true
        keeper.putBack("alarm")
        assertEquals(setOf("alarm"), keeper.turned)
        alarm.locked = false
        keeper.putBack("alarm")
        assertEquals(3, alarm.value)
    }

    @Test fun `alarm and ringer do not mix`() {
        val keeper = process()
        keeper.turn("ringer", 0)
        keeper.turn("alarm", 15)
        keeper.putBack("alarm")
        assertEquals(0, ringer.value)
        keeper.putBack("ringer")
        assertEquals(2, ringer.value)
    }

    @Test fun `nothing to do when it is there already`() {
        assertTrue(process().turn("alarm", 3))
        assertEquals(emptyMap(), disk.notes)
    }
}
