package online.fambrella.wear.phone

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.File
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** Photos of the family, when the phone sends them (`/avatar/<memberId>`). Without one the initial has to do. */
class Faces(context: Context) {
    private val folder = File(context.filesDir, "faces")
    private val loaded = MutableStateFlow(load())
    val all: StateFlow<Map<String, Bitmap>> = loaded

    /** [bytes] is null when the photo was removed. Called from any thread. */
    @Synchronized
    fun keep(memberId: String, bytes: ByteArray?) {
        val file = File(folder, name(memberId))
        if (bytes == null) {
            file.delete()
        } else {
            folder.mkdirs()
            file.writeBytes(bytes)
        }
        loaded.value = load()
    }

    operator fun get(memberId: String?): Bitmap? = memberId?.let { loaded.value[name(it)] }

    private fun load(): Map<String, Bitmap> =
        folder.listFiles().orEmpty().mapNotNull { file ->
            BitmapFactory.decodeFile(file.path)?.let { file.name to it }
        }.toMap()

    companion object {
        /** An id comes from outside and becomes a file name, so nothing but letters and digits survives. */
        fun name(memberId: String): String = memberId.filter { it.isLetterOrDigit() || it == '-' }
    }
}
