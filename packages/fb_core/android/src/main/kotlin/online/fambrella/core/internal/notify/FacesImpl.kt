package online.fambrella.core.internal.notify

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Shader
import android.graphics.Typeface
import android.util.LruCache
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.text.BreakIterator
import java.time.Duration
import java.util.Locale
import kotlin.coroutines.resume
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.core.DeviceSession
import online.fambrella.core.Face
import online.fambrella.core.Faces
import online.fambrella.core.R
import online.fambrella.core.internal.guarded
import online.fambrella.core.internal.store.replaceWith
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response

/** [Faces]: photos from the server, kept on the phone, and the first letter for everybody without one. */
internal class FacesImpl(
    private val context: Context,
    private val client: () -> OkHttpClient,
    private val scope: CoroutineScope,
    private val session: () -> DeviceSession?,
) : Faces {
    private val folder = File(context.cacheDir, "fb_faces")
    private val drawn = LruCache<String, Bitmap>(40)
    private val loading = HashMap<String, Deferred<Boolean>>()
    private val latin by lazy { font(R.font.fb_figtree_semibold) }
    private val arabic by lazy { font(R.font.fb_plex_arabic_semibold) }

    override suspend fun cached(face: Face, sizePx: Int): Bitmap = withContext(Dispatchers.IO) {
        val size = sizePx.coerceIn(16, 512)
        val file = face.photoUrl?.let(::fileOf)
        photo(file, size) ?: letter(face, size)
    }

    override suspend fun load(face: Face, sizePx: Int, wait: Duration): Bitmap {
        if (needsLoading(face)) withTimeoutOrNull(wait.toMillis()) { fetchOnce(face.photoUrl!!).await() }
        return cached(face, sizePx)
    }

    /** True when there is a photo that is not on the phone yet, or only an old copy of it. */
    fun needsLoading(face: Face): Boolean {
        val file = face.photoUrl?.let(::fileOf) ?: return false
        return System.currentTimeMillis() - file.lastModified() > KEEP_MS
    }

    /** Deletes all photos, for sign-out. */
    fun clear() {
        folder.deleteRecursively()
        drawn.evictAll()
    }

    // ------------------------------------------------------------------ photos

    /** Two notifications about the same person load the photo once. */
    private fun fetchOnce(url: String): Deferred<Boolean> = synchronized(loading) {
        loading[url]?.takeIf { it.isActive } ?: scope.async(Dispatchers.IO) { fetch(url) }.also { loading[url] = it }
    }

    private suspend fun fetch(photoUrl: String): Boolean {
        val session = session() ?: return false
        val base = session.apiBase.toHttpUrlOrNull() ?: return false
        val url = base.resolve(photoUrl) ?: return false
        val request = Request.Builder().url(url)
        // The token is for our own server only.
        if (url.scheme == base.scheme && url.host == base.host && url.port == base.port) {
            request.header("Authorization", "Device ${session.deviceToken}")
        }
        val bytes = download(client().newCall(request.build())) ?: return false
        return guarded({}) {
            val small = decode(bytes, STORED_PX) ?: return@guarded false
            val out = java.io.ByteArrayOutputStream()
            @Suppress("DEPRECATION") // The lossy variant has another name from Android 11 on.
            small.compress(Bitmap.CompressFormat.WEBP, 90, out)
            fileOf(photoUrl).replaceWith(out.toByteArray())
            drawn.evictAll()
            true
        } ?: false
    }

    private suspend fun download(call: Call): ByteArray? = suspendCancellableCoroutine { waiting ->
        waiting.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                if (waiting.isActive) waiting.resume(null)
            }

            override fun onResponse(call: Call, response: Response) {
                val bytes = runCatching {
                    response.use { r ->
                        if (!r.isSuccessful || r.body.source().request(MAX_BYTES)) null else r.body.source().buffer.readByteArray()
                    }
                }.getOrNull()
                if (waiting.isActive) waiting.resume(bytes)
            }
        })
    }

    private fun decode(bytes: ByteArray, target: Int): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        val shorter = minOf(bounds.outWidth, bounds.outHeight)
        if (shorter <= 0) return null
        val options = BitmapFactory.Options().apply { inSampleSize = Integer.highestOneBit((shorter / target).coerceAtLeast(1)) }
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    }

    /** The address may carry a signature that changes every time; the photo behind it does not. */
    private fun fileOf(url: String): File {
        val hash = MessageDigest.getInstance("SHA-256").digest(url.substringBefore('#').withoutSignature().toByteArray())
        return File(folder, hash.take(16).joinToString("") { "%02x".format(it) })
    }

    private fun String.withoutSignature(): String =
        if (contains("X-Amz-", ignoreCase = true) || contains("Signature=", ignoreCase = true)) substringBefore('?') else this

    // ------------------------------------------------------------------ drawing

    private fun photo(file: File?, size: Int): Bitmap? {
        if (file == null || !file.exists()) return null
        val key = "${file.name}/$size"
        drawn.get(key)?.let { return it }
        val source = BitmapFactory.decodeFile(file.path) ?: return null
        return round(size) { canvas, paint ->
            val scale = size.toFloat() / minOf(source.width, source.height)
            paint.shader = BitmapShader(source, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
                setLocalMatrix(
                    Matrix().apply {
                        setScale(scale, scale)
                        postTranslate((size - source.width * scale) / 2, (size - source.height * scale) / 2)
                    },
                )
            }
            canvas.drawCircle(size / 2f, size / 2f, size / 2f, paint)
        }.also { drawn.put(key, it) }
    }

    /** The same picture as `FbAvatar` in the app: letter, font, weight and size. */
    private fun letter(face: Face, size: Int): Bitmap {
        val letter = initialOf(face.name)
        val key = "$letter/${face.colorIndex}/$size"
        drawn.get(key)?.let { return it }
        return round(size) { canvas, paint ->
            paint.color = TINTS[Math.floorMod(face.colorIndex, TINTS.size)]
            canvas.drawCircle(size / 2f, size / 2f, size / 2f, paint)
            paint.color = INK
            paint.typeface = if (Character.UnicodeScript.of(letter.codePointAt(0)) == Character.UnicodeScript.ARABIC) arabic else latin
            paint.textAlign = Paint.Align.CENTER
            paint.textSize = size * 0.42f
            canvas.drawText(letter, size / 2f, size / 2f - (paint.ascent() + paint.descent()) / 2, paint)
        }.also { drawn.put(key, it) }
    }

    private fun font(id: Int): Typeface = runCatching { context.resources.getFont(id) }.getOrDefault(Typeface.DEFAULT_BOLD)

    private inline fun round(size: Int, draw: (Canvas, Paint) -> Unit): Bitmap {
        val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        draw(Canvas(bitmap), Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG))
        return bitmap
    }

    companion object {
        private const val STORED_PX = 256
        private const val MAX_BYTES = 8L * 1024 * 1024
        private const val KEEP_MS = 7 * 24 * 3600_000L
        private const val INK = 0xFF141E33.toInt()

        /** The colours of the family members, see `docs/DESIGN.md`. */
        private val TINTS = intArrayOf(
            0xFFE1C487.toInt(), 0xFFF4B894.toInt(), 0xFFFAB1B2.toInt(), 0xFFEBB3DD.toInt(),
            0xFFCBBDF9.toInt(), 0xFFACC7FF.toInt(), 0xFF89D4F1.toInt(), 0xFF96D9B4.toInt(),
        )

        private val TURKISH: Locale = Locale.forLanguageTag("tr")

        /**
         * The first letter of a name. A whole one, so that no accent is lost and no emoji cut in half, and in every
         * language with the Turkish capital İ, as in the app.
         */
        fun initialOf(name: String): String {
            val text = name.trim().ifEmpty { "?" }
            val end = BreakIterator.getCharacterInstance(Locale.ROOT).apply { setText(text) }.next()
            return text.substring(0, end).uppercase(TURKISH)
        }
    }
}
