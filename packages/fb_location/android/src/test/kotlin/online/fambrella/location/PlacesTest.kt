package online.fambrella.location

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import online.fambrella.core.Geofence

class PlacesTest {
    private val home = Day.HOME

    private fun place(id: String, east: Double, radiusM: Int = 150) =
        Geo.beside(home, east, 0.0).let { Geofence(id, it.lat, it.lng, radiusM) }

    private fun rest(accuracy: Float = 12f, isSure: Boolean = true) = Rest(Fix(0, home, accuracy), 0, isSure)

    @Test
    fun `the resting place and every place are watched`() {
        val fences = Fence.of(listOf(place("school", 900.0), place("kiosk", 400.0, radiusM = 50)), rest(), home, true)
        assertEquals(listOf(Fence.REST_ID, "school", "kiosk"), fences.map { it.id })
        assertEquals(listOf(120f, 150f, 100f), fences.map { it.radiusM })
        assertEquals(listOf(false, true, true), fences.map { it.isPlace })
    }

    @Test
    fun `without the motion sensor the circle around the resting place has to be quicker`() {
        val (quick, slow) = listOf(false, true).map { Fence.of(emptyList(), rest(), home, hasSensor = it).single().withinMs }
        assertTrue(quick < slow)
    }

    @Test
    fun `of very many places the nearest are watched`() {
        val places = List(160) { place("p$it", (160 - it) * 1000.0) }
        val fences = Fence.of(places, rest(), home, true)
        assertEquals(100, fences.size)
        assertEquals("p159", fences[1].id)
        assertFalse(fences.any { it.id == "p0" })
    }

    @Test
    fun `a resting place that is only guessed is watched too, because the phone may well be there`() {
        assertEquals(1, Fence.of(emptyList(), rest(isSure = false), home, true).size)
        assertEquals(emptyList(), Fence.of(emptyList(), null, null, true))
    }

    @Test
    fun `measuring the resting place again does not make Google start from anew`() {
        fun around(east: Double, accuracy: Float) =
            Fence.of(emptyList(), Rest(Fix(0, Geo.beside(home, east, 0.0), accuracy), 0, true), home, true).single()
        val before = around(0.0, 40f)
        assertTrue(around(12.0, 15f).isLike(before))
        assertFalse(around(55.0, 15f).isLike(before))
        assertFalse(before.isLike(null))
        val places = Fence.of(listOf(place("school", 0.0), place("school", 5.0)), null, home, true)
        assertFalse(places[1].isLike(places[0]), "whoever moves a place wants it exactly there")
    }

    @Test
    fun `the server hears at once of whoever may be arriving or leaving`() {
        val places = listOf(place("village", 3000.0, radiusM = 1000), place("school", 0.0))
        fun at(east: Double) = places.isNearEdge(Geo.beside(home, east, 0.0))
        assertTrue(at(0.0))
        assertTrue(at(390.0))
        assertFalse(at(900.0))
        assertTrue(at(1800.0))
        assertFalse(at(3000.0), "in the middle of a large place nobody arrives or leaves")
    }
}
