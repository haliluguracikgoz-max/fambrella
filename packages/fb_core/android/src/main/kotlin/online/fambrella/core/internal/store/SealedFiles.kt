package online.fambrella.core.internal.store

import android.content.Context
import java.io.File
import java.security.MessageDigest
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import online.fambrella.core.DeviceStorage

/** [DeviceStorage]: one encrypted file per name in the folder that can be read before the first unlock. */
internal class SealedFiles(
    override val context: Context,
    private val io: CoroutineDispatcher,
    note: (String) -> Unit,
) : DeviceStorage {
    /** Outside of every backup: on another phone these files would be worthless. */
    private val root = File(context.noBackupFilesDir, "fb")
    private val files = File(root, "files")
    private val vault = Vault(File(root, "key"), note)
    private val opening = Mutex()

    @Volatile
    private var sealer: Sealer? = null

    /** Where the database lives. */
    val databaseFile = File(root, "core.db")

    /** Reads the key once. Throws [Vault.Lost] when everything stored is unreadable. */
    suspend fun sealer(): Sealer = sealer ?: opening.withLock {
        sealer ?: withContext(io) { vault.open() }.also { sealer = it }
    }

    override suspend fun read(name: String): ByteArray? = withContext(io) {
        val sealed = runCatching { file(name).readBytes() }.getOrNull() ?: return@withContext null
        runCatching { sealer() }.getOrNull()?.open(sealed, name)
    }

    override suspend fun write(name: String, bytes: ByteArray) = withContext(io) {
        file(name).replaceWith(sealer().seal(bytes, name))
    }

    override suspend fun delete(name: String) {
        withContext(io) { file(name).delete() }
    }

    override suspend fun seal(bytes: ByteArray): ByteArray = sealer().let { s -> withContext(io) { s.seal(bytes, BLOB) } }

    override suspend fun open(sealed: ByteArray): ByteArray? = withContext(io) {
        runCatching { sealer() }.getOrNull()?.open(sealed, BLOB)
    }

    /** Deletes every file and the key. The next write starts with a new key. */
    suspend fun wipe() = opening.withLock {
        withContext(io) {
            files.deleteRecursively()
            vault.destroy()
            sealer = null
        }
    }

    // Names come from several plugins and may contain anything, so the file is called by the hash of the name.
    private fun file(name: String): File {
        val hash = MessageDigest.getInstance("SHA-256").digest(name.toByteArray())
        return File(files, hash.take(16).joinToString("") { "%02x".format(it) })
    }

    private companion object {
        const val BLOB = "blob"
    }
}
