package online.fambrella.core.internal

import android.content.Context
import java.time.Duration
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import online.fambrella.core.DeviceStorage
import online.fambrella.core.Envelope
import online.fambrella.core.Reminder
import online.fambrella.core.internal.remind.ReminderState
import online.fambrella.core.internal.remind.ReminderStore
import online.fambrella.core.internal.remind.RemindersImpl
import online.fambrella.core.parseJsonObject

/** One person, two phones, and a medicine that must not be taken twice. */
@OptIn(ExperimentalCoroutinesApi::class)
class RemindersTest {
    /** What a phone keeps while it is off. */
    private class Disk : ReminderStore, DeviceStorage {
        val states = LinkedHashMap<String, ReminderState>()
        private val files = HashMap<String, ByteArray>()

        override suspend fun loadStates() = states.values.toList()
        override suspend fun save(states: List<ReminderState>, gone: List<String>) {
            for (state in states) this.states[state.id] = state
            for (id in gone) this.states -= id
        }

        override suspend fun read(name: String) = files[name]
        override suspend fun write(name: String, bytes: ByteArray) {
            files[name] = bytes
        }

        override suspend fun delete(name: String) {
            files -= name
        }

        override suspend fun seal(bytes: ByteArray) = bytes
        override suspend fun open(sealed: ByteArray) = sealed
        override val context: Context get() = error("not here")
    }

    private val disk = Disk()

    /** What the person has heard and seen, with the seconds since the first dose was due. */
    private val seen = mutableListOf<String>()

    private fun TestScope.now(): Instant = DUE.plusMillis(currentTime)

    private fun TestScope.phone() = RemindersImpl(
        disk, disk, backgroundScope, { now() },
        object : RemindersImpl.Host {
            override fun setAlarm(at: Instant?) = Unit
            override fun ring(envelope: Envelope) = log("rings", envelope)
            override suspend fun lay(envelope: Envelope) = log("lies", envelope)
            override suspend fun reword(envelope: Envelope) = log("now says", envelope)
            override suspend fun remove(tag: String) {
                seen += "${currentTime / 1000} gone $tag"
            }

            override fun note(event: String, detail: String) = Unit

            private fun log(what: String, envelope: Envelope) {
                seen += "${currentTime / 1000} $what ${envelope.notify!!.title}"
            }
        },
    )

    private fun dose(id: String, min: Long, title: String): Reminder = Reminder.parse(
        parseJsonObject(
            """{"id":"$id","at":"${DUE.plus(Duration.ofMinutes(min))}","kind":"dose","title":"$title","body":"","channel":"meds","tag":"$id",
                "repeatEveryMin":10,"repeatUntil":"${DUE.plus(Duration.ofMinutes(min + 30))}","expiresAt":"${DUE.plus(Duration.ofHours(12))}"}""",
        )!!,
    )!!

    private val both = dose("nine", 0, "Tansiyon ve Antibiyotik")
    private val one = dose("nine", 0, "Antibiyotik")

    private fun TestScope.after(seconds: Long) {
        advanceTimeBy(Duration.ofSeconds(seconds).toMillis())
        runCurrent()
    }

    @Test
    fun `answered on the other phone it stops here and never rings again`() = runTest {
        val phone = phone()
        phone.load(listOf(both), layAgain = false)
        phone.update(emptyList())
        after(3600)
        assertEquals(listOf("0 rings Tansiyon ve Antibiyotik", "0 gone nine"), seen)
    }

    @Test
    fun `one of two taken in the app, the other phone asks only for the one that is left`() = runTest {
        val phone = phone()
        phone.load(listOf(both), layAgain = false)
        after(60)
        phone.update(listOf(one))
        after(600)
        assertEquals(listOf("0 rings Tansiyon ve Antibiyotik", "60 now says Antibiyotik", "600 rings Antibiyotik"), seen)
    }

    @Test
    fun `switched on again hours later it first hears what the server knows`() = runTest {
        phone().load(listOf(both), layAgain = false)
        seen.clear()
        // Off for five hours. The dose was taken on the other phone meanwhile.
        after(5 * 3600)
        seen.clear()
        val phone = phone()
        phone.load(listOf(both), layAgain = false)
        after(20)
        phone.update(emptyList())
        after(3600)
        assertEquals(listOf("${5 * 3600 + 20} gone nine"), seen)
    }

    @Test
    fun `without internet it asks a minute after it was switched on`() = runTest {
        after(5 * 3600)
        phone().load(listOf(both), layAgain = false)
        after(3600)
        assertEquals(listOf("${5 * 3600 + 60} rings Tansiyon ve Antibiyotik"), seen)
    }

    @Test
    fun `an alarm that starts the process rings at once`() = runTest {
        after(5)
        phone().load(listOf(both), layAgain = false)
        assertEquals(listOf("5 rings Tansiyon ve Antibiyotik"), seen)
    }

    @Test
    fun `taken here without internet, it does not ring because a relative ticks off one of the two`() = runTest {
        val phone = phone()
        phone.load(listOf(both), layAgain = false)
        phone.answered("nine")
        phone.update(listOf(one))
        after(3600)
        assertEquals(listOf("0 rings Tansiyon ve Antibiyotik"), seen)
    }

    @Test
    fun `an answer that was taken back asks once more, also without internet`() = runTest {
        val phone = phone()
        phone.load(listOf(both), layAgain = false)
        phone.done("nine")
        after(5)
        phone.snooze("nine", minutes = 10)
        after(700)
        assertEquals(listOf("0 rings Tansiyon ve Antibiyotik", "0 gone nine", "5 gone nine", "605 rings Tansiyon ve Antibiyotik"), seen)
    }

    private companion object {
        val DUE: Instant = Instant.parse("2026-12-30T09:00:00Z")
    }
}
