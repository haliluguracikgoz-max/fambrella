package online.fambrella.alert.ring

import android.content.Context
import android.media.AudioManager

/** The volume of alarms. */
internal class Volume(private val audio: AudioManager) : Knob {
    override val id = ALARM
    override fun get() = audio.getStreamVolume(AudioManager.STREAM_ALARM)
    override fun set(value: Int) = audio.setStreamVolume(AudioManager.STREAM_ALARM, value, 0)

    companion object {
        const val ALARM = "alarm"
    }
}

/** Normal, vibrate or silent. */
internal class RingerMode(private val audio: AudioManager) : Knob {
    override val id = RINGER
    override fun get() = audio.ringerMode

    override fun set(value: Int) {
        audio.ringerMode = value
        // Without access to Do Not Disturb some phones refuse without saying so.
        check(audio.ringerMode == value)
    }

    companion object {
        const val RINGER = "ringer"
    }
}

/** What was turned, in a small file that is on disk before [write] returns and can be read before the first unlock. */
internal class NotesOnDisk(context: Context) : Notes {
    private val file by lazy { context.getSharedPreferences("fb_alert_knobs", Context.MODE_PRIVATE) }

    override fun read(): Map<String, Int> = file.all.mapNotNull { (id, value) -> (value as? Int)?.let { id to it } }.toMap()

    override fun write(notes: Map<String, Int>) {
        val edit = file.edit().clear()
        notes.forEach { (id, value) -> edit.putInt(id, value) }
        edit.commit()
    }
}
