package online.fambrella.core.internal.guard

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build

/**
 * Some makers end apps that Android would let run, and have a page of their own where the person can allow it. None
 * of these pages is documented: every one of them may be missing, so there is always another way.
 */
internal enum class Maker(
    private val names: Set<String>,
    /** True when apps cannot start by themselves here unless the person allows it. */
    val strict: Boolean,
    private val pages: List<Page>,
) {
    Xiaomi(
        setOf("xiaomi", "redmi", "poco", "blackshark"), true,
        listOf(Page("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")),
    ),
    Huawei(
        setOf("huawei"), true,
        listOf(
            Page("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
            Page("com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"),
            Page("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"),
        ),
    ),
    Honor(
        setOf("honor", "hihonor"), true,
        listOf(
            Page("com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
            Page("com.hihonor.systemmanager", "com.hihonor.systemmanager.appcontrol.activity.StartupAppControlActivity"),
            Page("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
            Page("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"),
        ),
    ),
    Oppo(
        setOf("oppo", "realme"), true,
        listOf(
            Page("com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity"),
            Page("com.oplus.safecenter", "com.oplus.safecenter.startupapp.view.StartupAppListActivity"),
            Page("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"),
            Page("com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"),
            Page("com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"),
        ),
    ),
    OnePlus(
        setOf("oneplus"), false,
        listOf(
            Page("com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"),
            Page("com.oplus.safecenter", "com.oplus.safecenter.startupapp.view.StartupAppListActivity"),
        ),
    ),
    Vivo(
        setOf("vivo", "iqoo"), true,
        listOf(
            Page("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"),
            Page("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"),
            Page("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"),
        ),
    ),
    Samsung(
        setOf("samsung"), false,
        listOf(
            // The list "Never auto-sleeping apps".
            Page("com.samsung.android.lool", null, "com.samsung.android.sm.ACTION_OPEN_CHECKABLE_LISTACTIVITY", "activity_type" to 2),
            Page("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity"),
            Page("com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"),
        ),
    ),
    Transsion(
        setOf("tecno", "infinix", "itel", "transsion"), true,
        listOf(Page("com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartActivity")),
    ),
    Asus(
        setOf("asus"), false,
        listOf(Page("com.asus.mobilemanager", "com.asus.mobilemanager.autostart.AutoStartActivity")),
    ),
    ;

    /** One page: an activity by name, or by action. */
    class Page(val app: String, val activity: String?, val action: String? = null, val extra: Pair<String, Int>? = null) {
        fun intent(): Intent = Intent(action).setPackage(app).apply {
            activity?.let { component = ComponentName(app, it) }
            extra?.let { (name, value) -> putExtra(name, value) }
        }
    }

    /** The pages that exist on this phone, best first. */
    fun intents(context: Context): List<Intent> = pages.map(Page::intent).filter {
        runCatching { context.packageManager.resolveActivity(it, PackageManager.MATCH_DEFAULT_ONLY) ?: context.packageManager.resolveActivity(it, 0) }
            .getOrNull() != null
    }

    /** Whether the person has allowed starting, where the phone tells. Null when it does not. */
    fun allowed(context: Context): Boolean? {
        if (this != Xiaomi) return null
        return runCatching {
            // Not documented either. 0 means allowed, 1 not allowed, anything else unknown.
            val method = Class.forName("android.miui.AppOpsUtils")
                .getMethod("getApplicationAutoStart", Context::class.java, String::class.java)
            when (method.invoke(null, context, context.packageName) as? Int) {
                0 -> true
                1 -> false
                else -> null
            }
        }.getOrNull()
    }

    companion object {
        /** The maker of this phone, or null when it leaves apps alone. */
        fun of(manufacturer: String = Build.MANUFACTURER, brand: String = Build.BRAND): Maker? {
            val names = setOf(manufacturer.trim().lowercase(), brand.trim().lowercase())
            return entries.firstOrNull { m -> m.names.any { it in names } }
        }
    }
}
