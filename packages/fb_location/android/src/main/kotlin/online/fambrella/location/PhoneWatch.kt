package online.fambrella.location

/**
 * Notices when the battery falls below the limit. Once while it empties, and once more shortly before the end, so that
 * the family hears why the phone will soon be silent.
 */
internal class BatteryWatch {
    private var told = 0

    /** True when the server should hear of it now. */
    fun isNews(pct: Int, charging: Boolean, alertPct: Int): Boolean {
        val level = if (charging) 0 else if (pct <= LAST_PCT) 2 else if (pct <= alertPct) 1 else 0
        val isNews = level > told
        // A little more charge is no new discharge, unless it was plugged in or is well above the limit.
        if (level > told || charging || pct > alertPct + 5) told = level
        return isNews
    }

    private companion object {
        const val LAST_PCT = 3
    }
}

/**
 * Tells whether a person uses the phone, from what Android lets every app know. Whoever lies on the floor must not look
 * active, and whoever holds the phone answers a question too many with one touch. So a doubt never counts. There are
 * two proofs:
 *
 * - **The lock screen was there and is gone**, while nothing rang and no alert of ours had just pushed it aside. Android
 *   tells that, and a look at the lock shows it as well.
 * - **The screen stays lit for longer than it does by itself**, without a lock screen. Somebody who has none at all is
 *   seen only like this. It says nothing while there is any sound, during a call, while a screen of ours is in front, or
 *   on a phone that stays awake while it is charging.
 *
 * A phone call is none. Some phones answer by themselves, and those belong to people who cannot reach them. Android tells
 * nobody without a permission who began a call, and with the sound off not even that it rang. Whoever makes one has
 * opened the phone before.
 *
 * Each proof counts once, for the moment it is seen. A screen that then stays lit all afternoon proves nothing more: that
 * may be a film, or a map on the way.
 */
internal class UseWatch {
    /** What a look at the phone shows. */
    data class Look(
        val isLocked: Boolean = false,
        /** The phone has a code, a finger or a face, and [needsCode] when it wants one now. In a trusted place it does not. */
        val isSecure: Boolean = false,
        val needsCode: Boolean = false,
        /** A screen of ours is in front. An alert opens one by itself, and keeps the phone lit. */
        val isOurs: Boolean = false,
        /** An alarm clock or a caller. Both light the screen and may push the lock screen aside. */
        val isRinging: Boolean = false,
        /** Any sound at all: a film, a call, or an alarm clock that plays a song. */
        val isPlaying: Boolean = false,
        /** After how long without a touch the screen goes dark. */
        val darkAfterMs: Long = 60_000,
        /** It does not go dark while it is charging. */
        val staysLit: Boolean = false,
    )

    private var isLit = false
    private var isProven = false

    /** While it is, somebody should [look][isUsed] again after [nextLookIn]. */
    val isOpen: Boolean get() = isLit && !isProven

    /** Since when nothing else explains that the screen is lit. */
    private var litAt = NEVER
    private var onAt = NEVER

    /** The lock screen was there a second after the light. Before that it may only be on its way out. */
    private var wasLocked = false
    private var isTrusting = false
    private var alertAt = NEVER

    /** The screen went dark, or shows the screen saver. */
    fun onScreenOff() {
        isLit = false
        isProven = false
        wasLocked = false
    }

    /** The screen came on. */
    fun onScreenOn(now: Long) {
        onScreenOff()
        isLit = true
        litAt = now
        onAt = now
    }

    /** The first look comes a second after the light, and then one every minute. */
    fun nextLookIn(now: Long): Long = (onAt + HAND_MS - now).takeIf { it > 0 } ?: LOOK_MS

    /** Something of ours rings, or fills the screen. We may hear of it a moment after the screen came on. */
    fun onAlert(now: Long) {
        if (!isLit || now - litAt < LATE_MS) alertAt = now
        litAt = now
    }

    /**
     * Android says that the lock screen is gone. Returns whether a person did it, once. On a phone without a lock screen
     * Android says it whenever the screen lights up, and even a moment before.
     */
    fun isOpened(now: Long, look: Look): Boolean {
        if (isProven) return false
        // A finger may open the phone before the screen is on. Without a code any app may push the lock screen aside, as
        // some do that remind of a medicine: at once, and with a sound of their own.
        val isByHand = look.isSecure && !isTrusting || wasLocked && !look.isPlaying
        val isPerson = isByHand && !look.isRinging && now - alertAt >= OURS_MS
        wasLocked = false
        isProven = isPerson
        return isPerson
    }

    /** Whether the [look] shows for the first time that a person uses the phone. */
    fun isUsed(now: Long, look: Look): Boolean {
        if (look.isLocked) isTrusting = look.isSecure && !look.needsCode
        if (!isOpen) return false
        if (look.isOurs) alertAt = now
        if (look.isLocked) wasLocked = now - onAt >= HAND_MS else if (wasLocked && isOpened(now, look)) return true
        val isExplained = look.isLocked || look.isOurs || look.isRinging || look.isPlaying || look.staysLit
        if (isExplained) litAt = now
        isProven = now - litAt > look.darkAfterMs + MARGIN_MS
        return isProven
    }

    private companion object {
        const val NEVER = Long.MIN_VALUE / 2
        const val OURS_MS = 60_000L
        const val LATE_MS = 10_000L

        /** Nobody is quicker from the first light to the end of the lock screen. */
        const val HAND_MS = 1_000L
        const val LOOK_MS = 60_000L

        /** Longer than from one look to the next, because whatever rang may have ended in between. */
        const val MARGIN_MS = 90_000L
    }
}
