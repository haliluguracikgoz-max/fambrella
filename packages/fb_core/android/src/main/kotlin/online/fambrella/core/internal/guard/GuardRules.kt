package online.fambrella.core.internal.guard

import online.fambrella.core.Guard
import online.fambrella.core.GuardState

/** What Android says right now. Collected in one go, so that the rules can be tested without a phone. */
internal data class GuardFacts(
    val sdk: Int,
    /** Permissions in the manifest; the others can never be granted. */
    val declared: Set<String>,
    val granted: Set<String>,
    /** Permissions the person has refused for good: Android shows no dialog for them any more. */
    val refused: Set<String> = emptySet(),
    val notificationsOn: Boolean = true,
    /** False when the person has switched off SOS, siren, check-in or safety in the settings. */
    val urgentChannelsOpen: Boolean = true,
    val locationOn: Boolean = true,
    val exactAlarms: Boolean = true,
    val fullScreen: Boolean = true,
    val silentOverride: Boolean = false,
    /** Do Not Disturb mutes even alarms: nothing can be heard, whatever this app may do. */
    val totalSilence: Boolean = false,
    /** Android may put the app to sleep when nobody opens it for months. Null when this phone does not do that. */
    val mayExpire: Boolean? = null,
    /** Free from battery optimization. */
    val unrestricted: Boolean = false,
    /** The person has restricted the app in the battery settings. */
    val restricted: Boolean = false,
    val maker: MakerFacts? = null,
    val telephony: Boolean = true,
)

/** What is known about a phone whose maker ends apps by itself. */
internal data class MakerFacts(
    /** True when this maker keeps apps from starting unless the person allows it on a page of its own. */
    val strict: Boolean,
    /** What the phone says about that page's switch, where it can be asked. */
    val allowed: Boolean?,
    /** The person has been on that page. */
    val visited: Boolean,
    /** The app was ended for a long time although it was on that page, or although it should not be necessary. */
    val endedAgain: Boolean,
)

/** What has to be done next for a guard. */
internal sealed interface GuardWay {
    /** Android asks in a dialog. */
    data class Ask(val permissions: List<String>) : GuardWay

    /** A page of the settings. */
    data class Open(val page: Page) : GuardWay

    /** The page of the phone's maker. */
    data object Maker : GuardWay

    /** Pages of the settings. */
    enum class Page {
        App,
        Notifications,
        Channel,
        LocationSwitch,
        ExactAlarm,
        FullScreen,
        SilentOverride,
        Silence,
        BatteryRequest,
        Unused,
    }
}

/** Decides from the facts whether a guard is in order and what would help. Knows no Android. */
internal object GuardRules {
    const val NOTIFICATIONS = "android.permission.POST_NOTIFICATIONS"
    const val FINE = "android.permission.ACCESS_FINE_LOCATION"
    const val COARSE = "android.permission.ACCESS_COARSE_LOCATION"
    const val BACKGROUND = "android.permission.ACCESS_BACKGROUND_LOCATION"
    const val SMS = "android.permission.SEND_SMS"
    const val FULL_SCREEN = "android.permission.USE_FULL_SCREEN_INTENT"

    /** The permissions whose state matters. */
    val permissions = listOf(NOTIFICATIONS, FINE, COARSE, BACKGROUND, SMS)

    /** Whether a guard is in order. */
    fun state(guard: Guard, f: GuardFacts): GuardState = when {
        !exists(guard, f) -> GuardState.Unavailable
        way(guard, f) == null -> GuardState.Ok
        else -> GuardState.Missing
    }

    /** What helps next, or null when nothing is left to do. */
    fun way(guard: Guard, f: GuardFacts): GuardWay? = if (!exists(guard, f)) null else when (guard) {
        Guard.Notifications -> when {
            f.sdk >= 33 && NOTIFICATIONS !in f.granted -> ask(f, listOf(NOTIFICATIONS), GuardWay.Page.Notifications)
            !f.notificationsOn -> GuardWay.Open(GuardWay.Page.Notifications)
            !f.urgentChannelsOpen -> GuardWay.Open(GuardWay.Page.Channel)
            else -> null
        }
        Guard.Location -> location(f)
        Guard.BackgroundLocation -> when {
            f.sdk < 29 -> if (FINE in f.granted) null else GuardWay.Open(GuardWay.Page.App)
            BACKGROUND in f.granted -> null
            // Android does not even ask before the ordinary permission is there. We do not ask for that one here,
            // because the explanation on the screen speaks only of the background.
            FINE !in f.granted && COARSE !in f.granted -> GuardWay.Open(GuardWay.Page.App)
            else -> ask(f, listOf(BACKGROUND), GuardWay.Page.App)
        }
        Guard.ExactAlarm -> if (f.sdk < 31 || f.exactAlarms) null else GuardWay.Open(GuardWay.Page.ExactAlarm)
        Guard.FullScreen -> if (f.sdk < 34 || f.fullScreen) null else GuardWay.Open(GuardWay.Page.FullScreen)
        Guard.SilentOverride -> when {
            !f.silentOverride -> GuardWay.Open(GuardWay.Page.SilentOverride)
            f.totalSilence -> GuardWay.Open(GuardWay.Page.Silence)
            else -> null
        }
        Guard.Battery -> when {
            f.restricted -> GuardWay.Open(GuardWay.Page.App)
            !f.unrestricted -> GuardWay.Open(GuardWay.Page.BatteryRequest)
            f.maker != null && makerMissing(f.maker) -> GuardWay.Maker
            else -> null
        }
        Guard.Sms -> if (SMS in f.granted) null else ask(f, listOf(SMS), GuardWay.Page.App)
        Guard.Unused -> if (f.mayExpire == true) GuardWay.Open(GuardWay.Page.Unused) else null
    }

    private fun exists(guard: Guard, f: GuardFacts): Boolean = when (guard) {
        Guard.Location -> FINE in f.declared
        Guard.BackgroundLocation -> FINE in f.declared && (f.sdk < 29 || BACKGROUND in f.declared)
        Guard.FullScreen -> FULL_SCREEN in f.declared
        Guard.Sms -> f.telephony && SMS in f.declared
        Guard.Unused -> f.mayExpire != null
        else -> true
    }

    private fun location(f: GuardFacts): GuardWay? = when {
        // "Approximate" does not count: a place of 150 m cannot be recognised with it.
        FINE !in f.granted -> ask(f, listOf(FINE, COARSE), GuardWay.Page.App)
        !f.locationOn -> GuardWay.Open(GuardWay.Page.LocationSwitch)
        else -> null
    }

    private fun ask(f: GuardFacts, permissions: List<String>, otherwise: GuardWay.Page): GuardWay =
        if (permissions.any { it in f.refused }) GuardWay.Open(otherwise) else GuardWay.Ask(permissions.filter { it !in f.granted })

    private fun makerMissing(m: MakerFacts): Boolean = when {
        m.allowed == false -> true
        m.endedAgain -> true
        m.allowed == true -> false
        else -> m.strict && !m.visited
    }
}
