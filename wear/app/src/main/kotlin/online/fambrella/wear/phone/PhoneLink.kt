package online.fambrella.wear.phone

import online.fambrella.watchlink.Summary
import online.fambrella.wear.core.Phone

/** The way to the phone. What comes back arrives in [PhoneListener]. */
interface PhoneLink {
    /** Whether the phone is there right now. */
    suspend fun phone(): Phone

    /** The last summary the phone has written, or null when there is none. */
    suspend fun summary(): Summary?

    /** False when it is certain that the message did not leave the watch. */
    suspend fun send(path: String, json: String): Boolean
}
