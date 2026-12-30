package online.fambrella.core.internal.queue

import java.nio.ByteBuffer
import java.security.MessageDigest
import java.util.UUID
import kotlin.experimental.and
import kotlin.experimental.or

/**
 * The id of the SOS that takes over when "I need help" has not got through. It is made from the token of the button, so
 * that the server recognises both as one emergency, see `docs/api/device.md` "Calls arrive at least once".
 */
internal fun sosIdOfHelp(token: String): String {
    val hash = MessageDigest.getInstance("SHA-256").digest("help:$token".toByteArray())
    // The marks of a UUID of version 8.
    hash[6] = hash[6] and 0x0f or 0x80.toByte()
    hash[8] = hash[8] and 0x3f or 0x80.toByte()
    val bits = ByteBuffer.wrap(hash)
    return UUID(bits.long, bits.long).toString()
}
