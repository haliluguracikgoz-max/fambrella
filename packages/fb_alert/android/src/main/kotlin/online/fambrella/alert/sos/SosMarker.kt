package online.fambrella.alert.sos

import android.content.Context
import java.io.File
import java.time.Instant
import online.fambrella.core.OwnSos
import online.fambrella.core.SosKind
import online.fambrella.core.SosStage

/**
 * Says from the first moment after a restart that an SOS runs on this phone: a silent one must not be given away by
 * anything that happens before its record has been read. The file only exists meanwhile.
 */
internal class SosMarker(context: Context) {
    private val file by lazy { File(context.filesDir, "fb_alert_sos") }

    fun read(): OwnSos? = if (!file.exists()) null else runCatching {
        val (kind, at, id) = file.readText().split(' ', limit = 3)
        OwnSos(id, SosKind.valueOf(kind), Instant.parse(at), SosStage.Sending, emptyList())
    }.getOrNull()

    fun write(record: SosRecord?) {
        if (record == null || record.over) file.delete()
        else "${record.kind.name} ${record.askedAt} ${record.shownId}".let { if (!file.exists() || file.readText() != it) file.writeText(it) }
    }
}
