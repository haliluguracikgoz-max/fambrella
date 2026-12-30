package online.fambrella.wear

import android.graphics.Bitmap
import android.os.Build
import java.io.ByteArrayOutputStream
import java.time.Duration
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import online.fambrella.core.Face
import online.fambrella.core.FbCoreApi
import online.fambrella.watchlink.WatchLink

/** Keeps the photos of the family on the watch. Whoever has none stands there with the first letter, which the watch draws itself. */
internal class PhotoPost(private val core: FbCoreApi, private val watches: Watches) {
    private val turn = Mutex()

    /** The photo that lies at each path. */
    private var lying: Map<String, String> = emptyMap()

    suspend fun write() = turn.withLock {
        core.awaitReady()
        val members = core.config.value?.takeIf { core.session.value != null }?.summary?.members.orEmpty()
        val wanted = members.filter { it.photoUrl != null }.associate { "${WatchLink.AVATAR}/${it.memberId}" to it.face }
        if (wanted.mapValues { it.value.photoUrl } == lying) return
        for (path in watches.paths(WatchLink.AVATAR)) if (path !in wanted) watches.delete(path)
        lying = lying.filterKeys { it in wanted }
        for ((path, face) in wanted) {
            val url = face.photoUrl ?: continue
            if (lying[path] == url) continue
            val photo = photo(face) ?: continue
            if (watches.put(path, photo)) lying = lying + (path to url)
        }
    }

    /** Null while there is only the first letter to show, because the photo cannot be loaded. */
    private suspend fun photo(face: Face): ByteArray? {
        val picture = core.faces.load(face, SIDE, LOADING)
        if (picture.sameAs(core.faces.cached(face.copy(photoUrl = null), SIDE))) return null
        val format = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) Bitmap.CompressFormat.WEBP_LOSSY else {
            @Suppress("DEPRECATION")
            Bitmap.CompressFormat.WEBP
        }
        return ByteArrayOutputStream().also { picture.compress(format, QUALITY, it) }.toByteArray()
    }

    private companion object {
        const val SIDE = 96
        const val QUALITY = 85

        /** Nobody waits for it. */
        val LOADING: Duration = Duration.ofSeconds(30)
    }
}
