package online.fambrella.location

import kotlin.test.Test
import kotlin.test.assertEquals
import online.fambrella.location.FixFilter.Verdict

class FixFilterTest {
    private val home = Day.HOME
    private val filter = FixFilter()

    private fun fix(second: Int, east: Double = 0.0, accuracy: Float = 10f, speed: Float? = null) =
        Fix(second * 1000L, Geo.beside(home, east, 0.0), accuracy, speed)

    private fun judge(vararg fixes: Fix) = fixes.map { filter.judge(it) }

    @Test
    fun `the same moment told by two sources counts once`() {
        assertEquals(
            listOf(Verdict.Good, Verdict.Old, Verdict.Old, Verdict.Good),
            judge(fix(10), fix(10), fix(9), fix(11, accuracy = 8f)),
        )
        assertEquals(listOf(Verdict.Old), judge(Fix(11_800, home, 25f)), "Wi-Fi a moment after the satellites")
    }

    @Test
    fun `nonsense is dropped`() {
        val broken = listOf(
            Fix(1000, Spot(0.0, 0.0), 10f),
            Fix(2000, Spot(95.0, 10.0), 10f),
            Fix(3000, Spot(Double.NaN, 10.0), 10f),
            Fix(4000, home, Float.NaN),
            Fix(5000, home, 0f),
            Fix(6000, home, 4_000f),
        )
        assertEquals(List(broken.size) { Verdict.Vague }, judge(*broken.toTypedArray()))
    }

    @Test
    fun `a vague position says nothing while a better one is fresh`() {
        assertEquals(
            listOf(Verdict.Good, Verdict.Vague, Verdict.Good, Verdict.Good),
            judge(
                fix(0),
                fix(60, east = 700.0, accuracy = 900f),
                // It may be wrong by 900 metres, but not by five kilometres.
                fix(300, east = 5000.0, accuracy = 900f),
                fix(300 + 700, east = 5000.0, accuracy = 900f),
            ),
        )
    }

    @Test
    fun `a car on the motorway and a train are possible`() {
        val car = List(20) { fix(it * 15, east = it * 15 * 36.0, speed = 36f) }
        assertEquals(List(20) { Verdict.Good }, judge(*car.toTypedArray()))
        // An hour below the ground, or without a permission.
        assertEquals(listOf(Verdict.Good), judge(fix(300 + 3600, east = 280_000.0)))
    }

    @Test
    fun `satellites confirm a leap within seconds, Wi-Fi needs ten minutes`() {
        assertEquals(listOf(Verdict.Good, Verdict.Leap), judge(fix(0), fix(60, east = 80_000.0, accuracy = 30f)))
        assertEquals(listOf(Verdict.Leap, Verdict.Leap), judge(fix(300, 80_000.0, 30f), fix(600, 80_010.0, 30f)))
        assertEquals(listOf(Verdict.Good), judge(fix(660, 80_010.0, 30f)))
        assertEquals(listOf(Verdict.Leap), judge(fix(690, 200_000.0, 5f, speed = 1f)))
        assertEquals(listOf(Verdict.Good), judge(fix(693, 200_002.0, 5f, speed = 1f)))
    }

    @Test
    fun `a single wild position is forgotten`() {
        assertEquals(
            listOf(Verdict.Good, Verdict.Leap, Verdict.Good, Verdict.Leap),
            judge(fix(0), fix(30, 9_000.0, 20f), fix(60, 20.0), fix(560, 60_000.0, 20f)),
        )
    }

    @Test
    fun `whoever was here a moment ago cannot be in another town`() {
        judge(fix(0))
        assertEquals(Verdict.Good, FixFilter().apply { judge(fix(0)) }.judge(fix(4 * 3600, 300_000.0)))
        filter.stay(fix(4 * 3600 - 60))
        assertEquals(listOf(Verdict.Leap), judge(fix(4 * 3600, 300_000.0)))
    }

    @Test
    fun `the approximate position is taken as it is`() {
        assertEquals(Verdict.Good, filter.judge(fix(0, accuracy = 2_000f), roughly = true))
        assertEquals(Verdict.Good, filter.judge(fix(600, 90_000.0, 3_500f), roughly = true))
        assertEquals(Verdict.Old, filter.judge(fix(600, 90_000.0, 3_500f), roughly = true))
    }
}
