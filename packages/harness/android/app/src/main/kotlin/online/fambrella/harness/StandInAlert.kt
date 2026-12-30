package online.fambrella.harness

import java.time.Instant
import kotlinx.coroutines.flow.MutableStateFlow
import online.fambrella.core.AlertPort
import online.fambrella.core.FbCoreApi
import online.fambrella.core.OwnSos
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.core.SosStage

/** Says that an SOS runs and does nothing else, so that the core can be tested without `fb_alert`. */
internal class StandInAlert(private val core: FbCoreApi) : AlertPort {
    override val quiet = MutableStateFlow(false)
    override val sos = MutableStateFlow<OwnSos?>(null)

    override fun startSos(kind: SosKind, note: String?, id: String, at: Instant?): String {
        quiet.value = kind == SosKind.Silent
        sos.value = OwnSos(id, kind, at ?: core.now(), SosStage.entries.first(), emptyList())
        return id
    }

    override fun endSos(id: String, reason: SosEnd) {
        sos.value = null
        quiet.value = false
    }

    override fun startCrashCountdown(drill: Boolean) = Unit

    override fun stopSound() = Unit

    override suspend fun emergencyNumber() = "112"
}
