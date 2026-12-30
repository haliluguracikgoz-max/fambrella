package online.fambrella.wear.ui

import android.Manifest
import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.app.NotificationManagerCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import online.fambrella.wear.app
import online.fambrella.wear.core.Event
import online.fambrella.wear.openStoreOnPhone

class MainActivity : WatchActivity(), Outside {
    private var sosWanted by mutableIntStateOf(0)

    /** Opened to call for help. No alert may get in between. */
    private var calling = false

    private val prefs by lazy { getSharedPreferences("asked", MODE_PRIVATE) }

    override var notificationsAllowed by mutableStateOf(true)
        private set

    override var canEndSos by mutableStateOf(false)
        private set

    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { look() }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        look()
        val running = app.core.state.value.openEmergency != null
        if (savedInstanceState == null) {
            calling = wantsSos(intent)
            if (running || calling) sosWanted++
        }
        setContent { Screens(app, this, sosWanted) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        calling = wantsSos(intent)
        if (calling) sosWanted++
    }

    override fun onResume() {
        super.onResume()
        look()
        if (!calling) app.openUnseen(this)
        calling = false
    }

    private fun look() {
        notificationsAllowed = NotificationManagerCompat.from(this).areNotificationsEnabled()
        canEndSos = getSystemService(KeyguardManager::class.java).isDeviceSecure
        app.shareAlerts()
    }

    private fun wantsSos(intent: Intent?) = intent?.getBooleanExtra(EXTRA_SOS, false) == true

    // ---- Outside ----

    override fun offerAlertsOnce(): Boolean = first(OFFERED)

    override fun allowNotifications() {
        val first = first(ASKED)
        val maySystemAsk = Build.VERSION.SDK_INT >= 33 &&
            (first || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))
        if (maySystemAsk) {
            permission.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            open(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
        }
    }

    /** With the watch's own dialler when it has one, otherwise with the one of the phone. */
    override fun callEmergency(number: String) {
        val uri = Uri.fromParts("tel", number, null)
        if (!open(Intent(Intent.ACTION_DIAL, uri))) app.core.on(Event.Open(uri.toString()))
    }

    override fun openAppOnPhone() = openStoreOnPhone(this)

    override fun openAlert(key: String) = startActivity(AlertActivity.intent(this, key))

    private fun first(what: String): Boolean {
        if (prefs.getBoolean(what, false)) return false
        prefs.edit().putBoolean(what, true).apply()
        return true
    }

    private fun open(intent: Intent): Boolean =
        try {
            startActivity(intent)
            true
        } catch (_: ActivityNotFoundException) {
            false
        }

    companion object {
        /** Leads to the page only. Nothing is sent before the button there has been held. */
        const val EXTRA_SOS = "sos"
        private const val OFFERED = "alerts offered"
        private const val ASKED = "notifications"

        /** Opens the SOS page, or the live one when an SOS is running. */
        fun sos(context: Context): Intent = Intent(context, MainActivity::class.java).putExtra(EXTRA_SOS, true)
    }
}
