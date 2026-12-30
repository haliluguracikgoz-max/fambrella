package online.fambrella.core.internal

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import online.fambrella.core.Guard
import online.fambrella.core.GuardState
import online.fambrella.core.internal.guard.GuardFacts
import online.fambrella.core.internal.guard.GuardRules
import online.fambrella.core.internal.guard.GuardRules.BACKGROUND
import online.fambrella.core.internal.guard.GuardRules.COARSE
import online.fambrella.core.internal.guard.GuardRules.FINE
import online.fambrella.core.internal.guard.GuardRules.FULL_SCREEN
import online.fambrella.core.internal.guard.GuardRules.NOTIFICATIONS
import online.fambrella.core.internal.guard.GuardRules.SMS
import online.fambrella.core.internal.guard.GuardWay
import online.fambrella.core.internal.guard.GuardWay.Page
import online.fambrella.core.internal.guard.MakerFacts

class GuardRulesTest {
    private val all = setOf(NOTIFICATIONS, FINE, COARSE, BACKGROUND, SMS, FULL_SCREEN)
    private val good = GuardFacts(sdk = 36, declared = all, granted = all, silentOverride = true, unrestricted = true, mayExpire = false)

    private fun way(guard: Guard, facts: GuardFacts) = GuardRules.way(guard, facts)
    private fun state(guard: Guard, facts: GuardFacts) = GuardRules.state(guard, facts)

    @Test
    fun `when everything is allowed every guard is in order`() {
        for (guard in Guard.entries) assertEquals(GuardState.Ok, state(guard, good), guard.id)
    }

    @Test
    fun `old phones only miss what they have`() {
        val old = good.copy(sdk = 26, granted = setOf(FINE, COARSE, SMS), exactAlarms = false, fullScreen = false, mayExpire = null)
        for (guard in Guard.entries) {
            val expected = if (guard == Guard.Unused) GuardState.Unavailable else GuardState.Ok
            assertEquals(expected, state(guard, old), guard.id)
        }
    }

    @Test
    fun `notifications need the permission, the switch and the urgent channels`() {
        val none = good.copy(granted = emptySet())
        assertEquals(GuardWay.Ask(listOf(NOTIFICATIONS)), way(Guard.Notifications, none))
        assertEquals(GuardWay.Open(Page.Notifications), way(Guard.Notifications, none.copy(refused = setOf(NOTIFICATIONS))))
        assertEquals(GuardWay.Open(Page.Notifications), way(Guard.Notifications, good.copy(notificationsOn = false)))
        assertEquals(GuardWay.Open(Page.Channel), way(Guard.Notifications, good.copy(urgentChannelsOpen = false)))
    }

    @Test
    fun `an approximate position is not enough, nor is a switched-off one`() {
        val approximate = good.copy(granted = setOf(COARSE))
        assertEquals(GuardState.Missing, state(Guard.Location, approximate))
        assertEquals(GuardWay.Ask(listOf(FINE)), way(Guard.Location, approximate))
        assertEquals(GuardWay.Open(Page.LocationSwitch), way(Guard.Location, good.copy(locationOn = false)))
    }

    @Test
    fun `each of the two questions about the position asks only for its own`() {
        val none = good.copy(granted = emptySet())
        assertEquals(GuardWay.Ask(listOf(FINE, COARSE)), way(Guard.Location, none))
        assertEquals(GuardWay.Open(Page.App), way(Guard.BackgroundLocation, none))
        assertEquals(GuardWay.Ask(listOf(BACKGROUND)), way(Guard.BackgroundLocation, good.copy(granted = setOf(FINE, COARSE))))
        val refused = good.copy(granted = setOf(FINE, COARSE), refused = setOf(BACKGROUND))
        assertEquals(GuardWay.Open(Page.App), way(Guard.BackgroundLocation, refused))
    }

    @Test
    fun `total silence is missing even though passing is allowed`() {
        assertEquals(GuardWay.Open(Page.SilentOverride), way(Guard.SilentOverride, good.copy(silentOverride = false, totalSilence = true)))
        assertEquals(GuardWay.Open(Page.Silence), way(Guard.SilentOverride, good.copy(totalSilence = true)))
    }

    @Test
    fun `the battery needs the exemption, no restriction and the page of the maker`() {
        assertEquals(GuardWay.Open(Page.BatteryRequest), way(Guard.Battery, good.copy(unrestricted = false)))
        assertEquals(GuardWay.Open(Page.App), way(Guard.Battery, good.copy(unrestricted = false, restricted = true)))
        fun maker(strict: Boolean = true, allowed: Boolean? = null, visited: Boolean = false, endedAgain: Boolean = false) =
            way(Guard.Battery, good.copy(maker = MakerFacts(strict, allowed, visited, endedAgain)))
        assertEquals(GuardWay.Maker, maker())
        assertNull(maker(visited = true))
        assertNull(maker(allowed = true))
        assertEquals(GuardWay.Maker, maker(allowed = false, visited = true))
        // It was ended although the person has been there: something is still wrong.
        assertEquals(GuardWay.Maker, maker(visited = true, endedAgain = true))
        assertNull(maker(strict = false))
        assertEquals(GuardWay.Maker, maker(strict = false, endedAgain = true))
    }

    @Test
    fun `what is not built in or not in the phone is unavailable`() {
        val small = good.copy(declared = setOf(NOTIFICATIONS))
        for (guard in listOf(Guard.Location, Guard.BackgroundLocation, Guard.FullScreen, Guard.Sms)) {
            assertEquals(GuardState.Unavailable, state(guard, small), guard.id)
            assertNull(way(guard, small))
        }
        assertEquals(GuardState.Unavailable, state(Guard.Sms, good.copy(telephony = false)))
    }

    @Test
    fun `the app must not be put to sleep when nobody opens it`() {
        assertEquals(GuardWay.Open(Page.Unused), way(Guard.Unused, good.copy(mayExpire = true)))
        assertEquals(GuardState.Unavailable, state(Guard.Unused, good.copy(mayExpire = null)))
    }

    @Test
    fun `special permissions have pages of their own`() {
        assertEquals(GuardWay.Open(Page.ExactAlarm), way(Guard.ExactAlarm, good.copy(exactAlarms = false)))
        assertEquals(GuardWay.Open(Page.FullScreen), way(Guard.FullScreen, good.copy(fullScreen = false)))
        assertNull(way(Guard.FullScreen, good.copy(sdk = 33, fullScreen = false)))
    }
}
