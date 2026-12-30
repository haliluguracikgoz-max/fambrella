package online.fambrella.harness

import android.content.Context
import androidx.startup.Initializer
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.flow.MutableStateFlow
import online.fambrella.core.FbCore
import online.fambrella.core.FbCoreInitializer
import online.fambrella.core.ServiceWorker

/** Shows how a plugin attaches its work to the service of the core. */
class HarnessInitializer : Initializer<Unit> {
    override fun create(context: Context) = FbCore.get(context).service.attach(HarnessWorker())

    override fun dependencies(): List<Class<out Initializer<*>>> = listOf(FbCoreInitializer::class.java)
}

/** Does nothing but say since when it runs. */
private class HarnessWorker : ServiceWorker {
    override val id = "harness"
    override val wanted = MutableStateFlow(true)
    override val serviceTypes = 0
    override val status = MutableStateFlow<String?>(null)
    override val link = "/sharing"

    override suspend fun run() {
        status.value = "Harness worker runs since ${LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm:ss"))}"
        try {
            awaitCancellation()
        } finally {
            status.value = null
        }
    }
}
