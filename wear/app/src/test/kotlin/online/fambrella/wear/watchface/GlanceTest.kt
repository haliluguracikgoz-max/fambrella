package online.fambrella.wear.watchface

import android.app.Application
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import online.fambrella.wear.core.Phone
import online.fambrella.wear.fake.Scene
import online.fambrella.wear.shots.NOW
import online.fambrella.wear.shots.goneWithoutAWord
import online.fambrella.wear.shots.stateOf
import online.fambrella.wear.text.inLanguage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** What the wearer believes without opening anything, and what everybody around them can read. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [37], application = Application::class)
class GlanceTest {
    private val words = ApplicationProvider.getApplicationContext<Context>().inLanguage("tr").resources
    private val fine = stateOf(Scene.FINE, "tr")

    @Test
    fun `all are fine only as long as the watch can know it`() {
        val hour = 60 * 60_000L
        for (glance in listOf(glance(fine, NOW, words), glance(fine, NOW + 2 * hour, words))) {
            assertEquals("4/4", glance.short)
            assertEquals("Herkes iyi", glance.long)
        }
        assertEquals("–", glance(fine, NOW + 4 * hour, words).short)
        val away = glance(fine.copy(phone = Phone.AWAY), NOW, words)
        assertEquals("–", away.short)
        assertEquals("the reason is there to read", words.getString(online.fambrella.wear.R.string.phone_away), away.long)
        for (scene in listOf(Scene.SIGNED_OUT, Scene.NOTHING, Scene.NO_APP)) assertEquals("–", glance(stateOf(scene, "tr"), NOW, words).short)
    }

    @Test
    fun `an open alert counts before the family's data knows of it`() {
        val help = glance(stateOf(Scene.HELP, "tr"), NOW, words)
        assertEquals("Nermin", help.short)
        assertEquals("Nermin yardım istiyor", help.long)
        assertEquals("the ring is not full", 3 to 4, help.fine to help.known)
        assertEquals("Ayşe", glance(goneWithoutAWord("tr"), NOW, words).short)
    }

    @Test
    fun `nobody can read there that somebody hides`() {
        assertEquals(glance(fine, NOW, words), glance(stateOf(Scene.SILENT_SOS, "tr"), NOW, words))
    }

    @Test
    fun `off, it says so and claims nothing`() {
        val off = glance(stateOf(Scene.OFF, "tr"), NOW, words)
        assertEquals(listOf("Kapalı", "Fambrella kapalı", "Fambrella kapalı"), listOf(off.short, off.long, off.spoken))
        assertTrue(off.off)
        assertEquals("it does not grow old", off, glance(stateOf(Scene.OFF, "tr"), NOW + 48 * 60 * 60_000L, words))
        val french = ApplicationProvider.getApplicationContext<Context>().inLanguage("fr").resources
        assertEquals("half a word would be worse than none", "–", glance(stateOf(Scene.OFF, "fr"), NOW, french).short)
        val calls = glance(stateOf(Scene.OFF, "tr").copy(alerts = stateOf(Scene.SOS, "tr").alerts), NOW, words)
        assertEquals("the alarm of somebody else still counts", "Ayşe", calls.short)
    }

    @Test
    fun `somebody whose app is off is not counted as fine`() {
        val glance = glance(stateOf(Scene.MEMBER_OFF, "tr"), NOW, words)
        assertEquals("3/4", glance.short)
        assertEquals("Aile", glance.long)
    }
}
