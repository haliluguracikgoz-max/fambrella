package online.fambrella.location

import android.content.pm.ServiceInfo
import java.time.Duration
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import online.fambrella.core.FbCoreApi
import online.fambrella.core.Guard
import online.fambrella.core.GuardState
import online.fambrella.core.LocPoint
import online.fambrella.core.LocationPort
import online.fambrella.core.ServiceWorker

/** Collects positions while the one service of the app runs. Skeleton: `n-location` fills in [run] and the port. */
internal class LocationWorker(core: FbCoreApi) : ServiceWorker, LocationPort {
    override val id = "location"

    override val serviceTypes = ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION

    /** Off in the skeleton: [BUILT] turns true together with a real [run]. */
    override val wanted: StateFlow<Boolean> =
        combine(core.config, core.guards.states) { config, guards ->
            BUILT && LocationRules.wanted(config?.tracking?.enabled == true, guards[Guard.Location] ?: GuardState.Missing)
        }.stateIn(core.scope, SharingStarted.Eagerly, false)

    override val status = MutableStateFlow<String?>(null)

    override suspend fun run() {
        awaitCancellation()
    }

    override fun last(): LocPoint? = null

    override suspend fun current(timeout: Duration): LocPoint? = null

    private companion object {
        const val BUILT = false
    }
}
