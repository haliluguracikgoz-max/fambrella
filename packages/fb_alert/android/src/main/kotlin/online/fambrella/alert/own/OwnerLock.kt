package online.fambrella.alert.own

import android.app.Activity
import android.app.KeyguardManager
import kotlinx.coroutines.CompletableDeferred

/** What came of asking for the phone's own lock. [id] is what Dart gets. */
internal enum class OwnerCheck(val id: String) {
    Ok("ok"),
    Cancelled("cancelled"),

    /** The phone has no lock, so nobody could be asked. */
    NoLock("noLock"),
}

/** Asks for the phone's own lock, finger, face or code, so that nobody else can end an SOS. Belongs to the screen that asks. */
internal class OwnerLock(private val screen: Activity) {
    private var answer: CompletableDeferred<OwnerCheck>? = null

    suspend fun ask(title: String): OwnerCheck {
        val keyguard = screen.getSystemService(KeyguardManager::class.java)
        if (!keyguard.isDeviceSecure) return OwnerCheck.NoLock
        cancel()
        val asked = CompletableDeferred<OwnerCheck>().also { answer = it }
        if (keyguard.isKeyguardLocked) {
            // Whoever opens the phone has shown it. The screen stays in front.
            keyguard.requestDismissKeyguard(
                screen,
                object : KeyguardManager.KeyguardDismissCallback() {
                    override fun onDismissSucceeded() { asked.complete(OwnerCheck.Ok) }
                    override fun onDismissCancelled() { asked.complete(OwnerCheck.Cancelled) }
                    override fun onDismissError() { asked.complete(OwnerCheck.Cancelled) }
                },
            )
        } else {
            // The one way that works on every version of Android, with whatever lock the person has chosen.
            @Suppress("DEPRECATION")
            screen.startActivityForResult(keyguard.createConfirmDeviceCredentialIntent(title, null), REQUEST)
        }
        return asked.await()
    }

    /** From `onActivityResult` of the screen. True when it was for us. */
    fun onResult(request: Int, result: Int): Boolean {
        if (request != REQUEST) return false
        answer?.complete(if (result == Activity.RESULT_OK) OwnerCheck.Ok else OwnerCheck.Cancelled)
        return true
    }

    /** The screen is gone, or asks anew. */
    fun cancel() {
        answer?.complete(OwnerCheck.Cancelled)
    }

    private companion object {
        const val REQUEST = 7301
    }
}
