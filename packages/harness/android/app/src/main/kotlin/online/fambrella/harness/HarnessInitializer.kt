package online.fambrella.harness

import android.content.Context
import android.content.pm.ServiceInfo
import androidx.startup.Initializer
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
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
    }

    override fun dependencies(): List<Class<out Initializer<*>>> = listOf(FbCoreInitializer::class.java)
}

/** Does nothing but say since when it runs. */
private class HarnessWorker(
    override val id: String,
    override val serviceTypes: Int,
    override val wanted: StateFlow<Boolean>,
) : ServiceWorker {
    override val status = MutableStateFlow<String?>(null)
    override val link = "/sharing"

    override suspend fun run() {
        status.value = "The worker \"$id\" runs since ${LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm:ss"))}"
        try {
            awaitCancellation()
        } finally {
            status.value = null
        }
    }
}
