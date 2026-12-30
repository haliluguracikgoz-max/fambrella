package online.fambrella.alert

import android.content.Context
import android.os.SystemClock
import android.provider.Settings
import java.time.Instant

/** The clocks of this phone, for [Moment]. For the wall it takes the time of the server, because the phone's own may be wrong. */
internal class PhoneClock(private val context: Context, private val wall: () -> Instant) {
    // Stays the same for as long as the process lives.
    private val boot by lazy { Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, 0).toLong() }

    fun now() = Moment(boot, SystemClock.elapsedRealtime(), wall().toEpochMilli())
}
