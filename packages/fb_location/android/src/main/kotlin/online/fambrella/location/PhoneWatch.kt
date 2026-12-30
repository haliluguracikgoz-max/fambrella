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
 * Tells whether a person has unlocked the phone.
 *
 * Whoever lies on the floor must not look active, so this errs on the other side. Without a lock screen Android reports
 * an unlock whenever the screen comes on, and an alert of ours may switch it on and push a simple lock screen aside.
 */
internal class UnlockWatch {
    private var wasLocked = false
    private var isOn = true
    private var onAt = NEVER
    private var alertAt = NEVER

    /** The screen went dark. */
    fun onScreenOff() {
        isOn = false
    }

    /** The screen came on. [isLocked] when the lock screen shows. */
    fun onScreenOn(now: Long, isLocked: Boolean) {
        isOn = true
        onAt = now
        wasLocked = isLocked
    }

    /** Something of ours rings, or fills the screen. We hear of it a moment later. */
    fun onAlert(now: Long) {
        if (!isOn || now - onAt < LATE_MS) alertAt = now
    }

    /**
     * Android says that the lock screen is gone. Returns whether a person did it. When it takes a code or a finger
     * ([isSecure]) there was always one. That matters because a finger may open the phone before the screen is on.
     */
    fun isPerson(now: Long, isSecure: Boolean): Boolean {
        val isOurs = now - alertAt < OURS_MS
        return ((wasLocked || isSecure) && !isOurs).also { wasLocked = false }
    }

    private companion object {
        const val NEVER = Long.MIN_VALUE / 2
        const val OURS_MS = 60_000L
        const val LATE_MS = 10_000L
    }
}
