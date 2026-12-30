package online.fambrella.core.internal.notify

/**
 * Whether the permanent notification may be read on the lock screen. Everybody may see there that the location is shared,
 * and with how many people. Only one that was not there before a silent SOS must not appear because of it. It stays away
 * from there when the SOS is over, until the person has opened the app: somebody may still be holding the phone.
 */
internal class LockScreen(private val memory: Memory) {
    /** Where that is kept, because the process may end in the middle of an SOS. */
    interface Memory {
        var keepsAway: Boolean
    }

    val keepsAway: Boolean get() = memory.keepsAway

    /** An SOS begins on this phone. [wasThere]: the notification was already to be seen. */
    fun onSos(silent: Boolean, wasThere: Boolean) {
        if (!silent) set(false) else if (!wasThere) set(true)
    }

    /**
     * The service is about to show itself for the first time in this process. A plugin may start it for a silent SOS
     * before the core has heard of that SOS; when it is [known], what was kept is right. Returns whether something changes.
     */
    fun onService(silentSos: Boolean, known: Boolean): Boolean = silentSos && !known && set(true)

    /** The person has the app before them, or has started the protection again. Returns whether something changes. */
    fun onPerson(silentSos: Boolean): Boolean = !silentSos && set(false)

    private fun set(value: Boolean): Boolean {
        if (memory.keepsAway == value) return false
        memory.keepsAway = value
        return true
    }
}
