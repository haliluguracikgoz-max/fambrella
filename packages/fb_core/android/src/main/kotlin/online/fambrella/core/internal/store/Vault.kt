package online.fambrella.core.internal.store

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.io.IOException
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** Encrypts and decrypts with a key that never leaves this phone. Pure Java, so that it can be tested. */
internal class Sealer(key: ByteArray) {
    private val key = SecretKeySpec(key, "AES")

    /** Encrypts. [name] is bound to the result: under another name it cannot be opened. */
    fun seal(plain: ByteArray, name: String): ByteArray {
        val iv = ByteArray(IV).also(random::nextBytes)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        cipher.updateAAD(name.toByteArray())
        val sealed = cipher.doFinal(plain)
        return ByteArray(1 + IV + sealed.size).also {
            it[0] = VERSION
            iv.copyInto(it, 1)
            sealed.copyInto(it, 1 + IV)
        }
    }

    /** Decrypts what [seal] made, or null when it is damaged or from somewhere else. */
    fun open(sealed: ByteArray, name: String): ByteArray? {
        if (sealed.size < 1 + IV + TAG_BITS / 8 || sealed[0] != VERSION) return null
        return try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, sealed, 1, IV))
            cipher.updateAAD(name.toByteArray())
            cipher.doFinal(sealed, 1 + IV, sealed.size - 1 - IV)
        } catch (_: GeneralSecurityException) {
            null
        }
    }

    companion object {
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val VERSION: Byte = 1
        private const val IV = 12
        private const val TAG_BITS = 128
        private val random = SecureRandom()

        fun newKey(): ByteArray = ByteArray(32).also(random::nextBytes)
    }
}

/**
 * Keeps the key of the [Sealer]. It lies in a file, wrapped by a key inside the Android Keystore that no app and no
 * backup can read. The Keystore key needs no unlocked phone, so everything works before the first unlock too.
 */
internal class Vault(private val file: File, private val note: (String) -> Unit) {
    /** The stored data cannot be read any more: another phone, or a broken Keystore. */
    class Lost(cause: Throwable) : IOException("key lost", cause)

    /** Opens the vault, or makes a new one when there is none. Slow (Keystore), never call it on the main thread. */
    fun open(): Sealer {
        val wrapped = runCatching { file.readBytes() }.getOrNull() ?: return create()
        return Sealer(unwrap(wrapped))
    }

    /** Forgets the key. What was sealed with it is worthless from then on. */
    fun destroy() {
        file.delete()
        runCatching { keystore().deleteEntry(ALIAS) }
    }

    private fun create(): Sealer {
        val key = Sealer.newKey()
        val wrapped = try {
            retrying {
                val cipher = Cipher.getInstance(TRANSFORMATION)
                cipher.init(Cipher.ENCRYPT_MODE, newMasterKey())
                byteArrayOf(IN_KEYSTORE, cipher.iv.size.toByte()) + cipher.iv + cipher.doFinal(key)
            }
        } catch (e: Exception) {
            // Some phones have a broken Keystore. The app's private folder still protects the key from other apps,
            // and a phone that cannot stay signed in would protect nobody.
            note("keystore unavailable: ${e.javaClass.simpleName}")
            byteArrayOf(PLAIN) + key
        }
        file.replaceWith(wrapped)
        return Sealer(key)
    }

    private fun unwrap(wrapped: ByteArray): ByteArray = try {
        when (wrapped.firstOrNull()) {
            PLAIN -> wrapped.copyOfRange(1, wrapped.size)
            IN_KEYSTORE -> retrying {
                val ivSize = wrapped[1].toInt()
                val cipher = Cipher.getInstance(TRANSFORMATION)
                val master = keystore().getKey(ALIAS, null) as? SecretKey ?: throw Missing()
                cipher.init(Cipher.DECRYPT_MODE, master, GCMParameterSpec(128, wrapped, 2, ivSize))
                cipher.doFinal(wrapped, 2 + ivSize, wrapped.size - 2 - ivSize)
            }
            else -> throw IOException("unknown format")
        }
    } catch (e: Exception) {
        throw Lost(e)
    }

    private fun newMasterKey(): SecretKey {
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER)
        generator.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return generator.generateKey()
    }

    private fun keystore() = KeyStore.getInstance(PROVIDER).apply { load(null) }

    private class Missing : GeneralSecurityException("no key")

    /** The Keystore sometimes fails for a moment, above all right after the phone was switched on. */
    private fun <T> retrying(block: () -> T): T {
        for (pauseMs in longArrayOf(50, 200, 800, 2000)) {
            try {
                return block()
            } catch (e: AEADBadTagException) {
                throw e
            } catch (_: Exception) {
                Thread.sleep(pauseMs)
            }
        }
        return block()
    }

    private companion object {
        const val PROVIDER = "AndroidKeyStore"
        const val ALIAS = "fambrella.core"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val PLAIN: Byte = 0
        const val IN_KEYSTORE: Byte = 1
    }
}

/** Writes a file completely or not at all, also when the phone is switched off in between. */
internal fun File.replaceWith(bytes: ByteArray) {
    parentFile?.mkdirs()
    val fresh = File(parentFile, "$name.new")
    fresh.outputStream().use {
        it.write(bytes)
        it.fd.sync()
    }
    if (!fresh.renameTo(this)) {
        delete()
        if (!fresh.renameTo(this)) throw IOException("cannot replace $name")
    }
}
