package online.fambrella.core.internal.guard

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import androidx.core.location.LocationManagerCompat
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import online.fambrella.core.Guard
import online.fambrella.core.GuardState
import online.fambrella.core.Guards
import online.fambrella.core.internal.notify.Channels
import online.fambrella.core.internal.service.Alarms
import online.fambrella.core.internal.store.Prefs

/** [Guards]: asks Android what is allowed and shows the right dialog or page. */
internal class GuardsImpl(
    private val context: Context,
    private val prefs: Prefs,
    private val alarms: Alarms,
    private val channels: Channels,
    private val inTotalSilence: () -> Boolean,
    private val currentActivity: () -> android.app.Activity?,
    private val changed: (Map<Guard, GuardState>) -> Unit,
) : Guards {
    private val _states = MutableStateFlow<Map<Guard, GuardState>>(emptyMap())
    private val waiting = ConcurrentHashMap<Int, CompletableDeferred<Unit>>()
    private val maker = Maker.of()

    /** From the manifest, which cannot change while the app runs. */
    private val declared: Set<String> by lazy {
        runCatching {
            @Suppress("DEPRECATION")
            context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions?.toSet()
        }.getOrNull().orEmpty()
    }

    override val states: StateFlow<Map<Guard, GuardState>> = _states.asStateFlow()

    override fun check(guard: Guard): GuardState = GuardRules.state(guard, facts())

    override fun refresh() {
        expiry.ask()
        look()
    }

    /** The same without a question to the Play services, which phones before Android 11 need. For every sign of life. */
    fun look() {
        val facts = facts()
        val now = Guard.entries.associateWith { GuardRules.state(it, facts) }
        val before = _states.value
        _states.value = now
        if (before != now) changed(now)
    }

    /** What [fix] would do, with the name Dart uses. */
    fun nextStep(guard: Guard): String = when (val way = GuardRules.way(guard, facts())) {
        null -> "none"
        is GuardWay.Ask -> "dialog"
        // The one page that is only a dialog over the app.
        is GuardWay.Open -> if (way.page == GuardWay.Page.BatteryRequest) "dialog" else "settings"
        GuardWay.Maker -> "maker"
    }

    /** What Android calls the choice "all the time" for the position. Null before Android 11, where a dialog asks. */
    fun backgroundLocationLabel(): String? =
        if (Build.VERSION.SDK_INT < 30) null else context.packageManager.backgroundPermissionOptionLabel.toString()

    /** Whether Android would give positions to the service now. In the background only with "all the time". */
    fun mayLocate(appVisible: Boolean): Boolean =
        (has(GuardRules.FINE) || has(GuardRules.COARSE)) &&
            (appVisible || Build.VERSION.SDK_INT < 29 || has(GuardRules.BACKGROUND))

    private fun has(permission: String) =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    override suspend fun fix(guard: Guard) {
        val way = GuardRules.way(guard, facts()) ?: return refresh()
        visit(guard)
        if (way == GuardWay.Maker) prefs.makerVisitedAt = System.currentTimeMillis()
        refresh()
    }

    override suspend fun openAppSettings() {
        visit(null)
        refresh()
    }

    /** Leads the person to what [guard] needs, or to the page of the app, and waits until they are back. */
    private suspend fun visit(guard: Guard?) {
        val ticket = nextTicket()
        val back = CompletableDeferred<Unit>()
        waiting[ticket] = back
        val intent = FbGuardActivity.intent(context, guard, ticket)
        val activity = currentActivity()
        val started = runCatching {
            // Above the app's own screen, so that "back" leads there again.
            if (activity != null) activity.startActivity(intent)
            else context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }.isSuccess
        if (started) back.await()
        waiting.remove(ticket)
    }

    // ------------------------------------------------------------------ for FbGuardActivity

    fun way(guard: Guard): GuardWay? = GuardRules.way(guard, facts())

    fun onBack(ticket: Int) {
        waiting[ticket]?.complete(Unit)
        refresh()
    }

    /** Android has shown no dialog: from now on only the settings help. */
    fun onRefusedForGood(permissions: List<String>) {
        prefs.refused += permissions
    }

    /** The pages to try, best first. The last one exists on every phone. */
    @SuppressLint("BatteryLife") // A safety app that has to be reachable while the phone sleeps: an accepted reason.
    fun intents(way: GuardWay): List<Intent> {
        val app = Uri.fromParts("package", context.packageName, null)
        val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app)
        val special = when (way) {
            is GuardWay.Ask -> emptyList()
            GuardWay.Maker -> maker?.intents(context).orEmpty()
            is GuardWay.Open -> when (way.page) {
                GuardWay.Page.App -> emptyList()
                GuardWay.Page.Notifications -> listOf(notifications(Settings.ACTION_APP_NOTIFICATION_SETTINGS))
                GuardWay.Page.Channel -> listOfNotNull(
                    channels.firstClosedUrgent()?.let {
                        notifications(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_CHANNEL_ID, it)
                    },
                    notifications(Settings.ACTION_APP_NOTIFICATION_SETTINGS),
                )
                GuardWay.Page.LocationSwitch -> listOf(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
                GuardWay.Page.ExactAlarm ->
                    if (Build.VERSION.SDK_INT >= 31) listOf(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, app)) else emptyList()
                GuardWay.Page.FullScreen ->
                    if (Build.VERSION.SDK_INT >= 34) listOf(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, app)) else emptyList()
                GuardWay.Page.SilentOverride -> listOf(
                    // The first one leads straight to this app, the second one to the list of all apps.
                    Intent("android.settings.NOTIFICATION_POLICY_ACCESS_DETAIL_SETTINGS", app),
                    Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS),
                )
                GuardWay.Page.Silence -> listOf(
                    Intent("android.settings.ZEN_MODE_SETTINGS"),
                    Intent(Settings.ACTION_ZEN_MODE_PRIORITY_SETTINGS),
                    Intent(Settings.ACTION_SOUND_SETTINGS),
                )
                GuardWay.Page.Unused -> listOfNotNull(
                    runCatching { IntentCompat.createManageUnusedAppRestrictionsIntent(context, context.packageName) }.getOrNull(),
                )
                GuardWay.Page.BatteryRequest -> listOf(
                    Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, app),
                    Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
                )
            }
        }
        return special + details
    }

    private fun notifications(action: String) = Intent(action).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)

    // ------------------------------------------------------------------ facts

    private fun facts(): GuardFacts {
        val granted = GuardRules.permissions.filter(::has).toSet()
        // Allowed in the settings after all: next time the dialog may be asked for again.
        if (prefs.refused.any { it in granted }) prefs.refused -= granted
        val notifications = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val activities = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val location = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        return GuardFacts(
            sdk = Build.VERSION.SDK_INT,
            declared = declared,
            granted = granted,
            refused = prefs.refused,
            notificationsOn = notifications.areNotificationsEnabled(),
            urgentChannelsOpen = !notifications.areNotificationsEnabled() || channels.firstClosedUrgent() == null,
            locationOn = location != null && LocationManagerCompat.isLocationEnabled(location),
            exactAlarms = alarms.canBeExact(),
            fullScreen = Build.VERSION.SDK_INT < 34 || notifications.canUseFullScreenIntent(),
            silentOverride = notifications.isNotificationPolicyAccessGranted,
            totalSilence = inTotalSilence(),
            mayExpire = expiry.known,
            unrestricted = power.isIgnoringBatteryOptimizations(context.packageName),
            restricted = Build.VERSION.SDK_INT >= 28 && activities.isBackgroundRestricted,
            maker = maker?.let { m ->
                // Without a page there is nothing the person could do.
                if (m.intents(context).isEmpty()) null
                else MakerFacts(m.strict, m.allowed(context), prefs.makerVisitedAt > 0, prefs.endedAt > prefs.makerVisitedAt)
            },
            telephony = context.packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY),
        )
    }

    private val expiry = Expiry(context) { refresh() }

    private fun nextTicket(): Int = synchronized(this) { ++tickets }

    private var tickets = 0
}
