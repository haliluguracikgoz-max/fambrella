package online.fambrella.alert.emergency

import android.Manifest.permission.CALL_PHONE
import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.content.res.Resources
import android.net.Uri
import android.telephony.TelephonyManager
import online.fambrella.alert.sms.Phones

/** Calls people and the emergency number, also from a phone that is locked. */
internal class Dialler(private val context: Context) {
    /** The country this phone is in, `TR`, as far as that can be known. */
    fun country(): String? {
        val phone = context.getSystemService(TelephonyManager::class.java)
        // A tablet without a radio may refuse the question.
        fun ask(what: () -> String?) = runCatching(what).getOrNull()
        val locale = Resources.getSystem().configuration.locales[0]
        return EmergencyNumbers.country(ask { phone?.networkCountryIso }, ask { phone?.simCountryIso }, locale.country)
    }

    /** The emergency number there. Needs nothing: no session, no permission, no unlocked phone. */
    fun emergencyNumber(): String = EmergencyNumbers.of(country())

    /** Whether [call] calls without a dialler in between. */
    val callsAtOnce: Boolean get() = context.checkSelfPermission(CALL_PHONE) == PERMISSION_GRANTED

    /**
     * Opens a dialler with the emergency number; no app may call one by itself. On a locked phone that is the one for
     * emergency calls, which every phone shows above its lock. Where a maker has put it somewhere else, the person has
     * to unlock for the ordinary one.
     */
    fun emergency(from: Context, number: String = emergencyNumber()) {
        val tel = Uri.fromParts("tel", number, null)
        if (isLocked()) for (action in ABOVE_LOCK) if (start(from, Intent(action, tel))) return
        dial(from, tel)
    }

    /** Calls somebody. Without the permission the dialler opens with the number in it. */
    fun call(from: Context, phone: String) {
        val tel = Uri.fromParts("tel", Phones.dialable(phone), null)
        if (!(callsAtOnce && start(from, Intent(Intent.ACTION_CALL, tel)))) dial(from, tel)
    }

    private fun dial(from: Context, tel: Uri) = unlocked(from) { start(from, Intent(Intent.ACTION_DIAL, tel)) }

    /** Does something that is only seen on an unlocked phone; on a locked one the person is asked to unlock it first. */
    fun unlocked(from: Context, otherwise: () -> Unit = {}, what: () -> Unit) {
        if (from !is Activity || !isLocked()) return what()
        context.getSystemService(KeyguardManager::class.java).requestDismissKeyguard(
            from,
            object : KeyguardManager.KeyguardDismissCallback() {
                override fun onDismissSucceeded() = what()
                override fun onDismissCancelled() = otherwise()
                override fun onDismissError() = otherwise()
            },
        )
    }

    private fun isLocked() = context.getSystemService(KeyguardManager::class.java).isKeyguardLocked

    private fun start(from: Context, intent: Intent): Boolean = try {
        from.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    } catch (_: RuntimeException) {
        // No such app, or not for us.
        false
    }

    private companion object {
        /** The emergency dialler of Android under its two names. */
        val ABOVE_LOCK = listOf("com.android.phone.EmergencyDialer.DIAL", "android.intent.action.DIAL_EMERGENCY")
    }
}
