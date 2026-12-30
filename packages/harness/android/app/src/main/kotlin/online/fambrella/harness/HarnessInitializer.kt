package online.fambrella.harness

import android.content.Context
import android.content.pm.ServiceInfo
import androidx.startup.Initializer
import java.io.File
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import online.fambrella.alert.FbAlertInitializer
import online.fambrella.core.FbCore
import online.fambrella.core.FbCoreInitializer
import online.fambrella.core.ServiceWorker

/** Shows how a plugin attaches its work to the service of the core. */
class HarnessInitializer : Initializer<Unit> {
    override fun create(context: Context) {
        val core = FbCore.get(context)
        core.service.attach(HarnessWorker("harness", 0, MutableStateFlow(true)))
        // Like fb_location: Android gives this type only with a permission, and in the background only with a second one.
        val sharing = core.config.map { it?.tracking?.enabled == true }.stateIn(core.scope, SharingStarted.Eagerly, false)
        core.service.attach(HarnessWorker("harness location", ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION, sharing))
        if (Alone(context).on) {
            // Whoever registers last gets an envelope, and "not handled" leaves it to the core.
            core.handle(alerts) { false }
            core.handleCritical { false }
        }
    }

    override fun dependencies(): List<Class<out Initializer<*>>> = listOf(FbCoreInitializer::class.java, FbAlertInitializer::class.java)

    private companion object {
        /** What fb_alert takes over. */
        val alerts = setOf(
            "siren.start", "siren.stop", "sos.start", "sos.update", "sos.end", "sos.reach", "checkin.ask", "timer.due", "timer.alert",
            "reminder.timer",
        )
    }
}

/**
 * Leaves every alert to the core, as if fb_alert were not there: that is what has to work when it fails. Counts from the
 * next process on, also before the first unlock.
 */
internal class Alone(context: Context) {
    private val note = File(context.createDeviceProtectedStorageContext().noBackupFilesDir, "harness-alone")

    var on: Boolean
        get() = note.exists()
        set(on) {
            if (on) note.createNewFile() else note.delete()
        }
}

/** Does nothing but say since when it runs. */
internal class HarnessWorker(
    override val id: String,
    override val serviceTypes: Int,
    override val wanted: StateFlow<Boolean>,
) : ServiceWorker {
    override val status = MutableStateFlow<String?>(null)
    override val link = "/sharing"

    override suspend fun run() {
        status.value = "The worker \"$id\" runs since ${LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm:ss"))}"
        try {
            if (serviceTypes == 0) line.filterNotNull().collect { status.value = it } else awaitCancellation()
        } finally {
            status.value = null
        }
    }

    companion object {
        /** Replaces the line of the worker without a type, see [CommandReceiver]. */
        val line = MutableStateFlow<String?>(null)
    }
}
