package online.fambrella.alert.ring

/** Something of the phone that we turn for a while: a volume, the ringer. */
internal interface Knob {
    val id: String
    fun get(): Int
    fun set(value: Int)
}

/** A few numbers that are on disk as soon as [write] has returned. */
internal interface Notes {
    fun read(): Map<String, Int>
    fun write(notes: Map<String, Int>)
}

/**
 * Turns knobs and puts them back. What it was is written down before anything is touched, so that nobody is left with
 * the alarm at full volume, or with a phone that stays mute, because the process died in between.
 */
internal class Keeper(knobs: List<Knob>, private val notes: Notes) {
    private val knobs = knobs.associateBy { it.id }

    /** Whether something is turned right now, also from before a restart. */
    @get:Synchronized val turned: Set<String> get() = notes.read().keys

    /** Turns a knob. The value to go back to is the one from before the first turn. False when it could not be turned. */
    @Synchronized fun turn(id: String, value: Int): Boolean {
        val knob = knobs[id] ?: return false
        val before = runCatching { knob.get() }.getOrNull() ?: return false
        if (before == value) return true
        val known = notes.read()
        if (id !in known) notes.write(known + (id to before))
        val done = runCatching { knob.set(value) }.isSuccess
        if (!done && id !in known) notes.write(known)
        return done
    }

    /** Puts a knob back to where it was, if we have turned it. */
    @Synchronized fun putBack(id: String) {
        val known = notes.read()
        val before = known[id] ?: return
        if (runCatching { knobs[id]?.set(before) }.isSuccess) notes.write(known - id)
    }
}
