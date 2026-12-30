package online.fambrella.core.internal.link

import online.fambrella.core.NetworkKind

/**
 * Finds the longest quiet time a network allows before it silently forgets a connection. Longer is better for the
 * battery; too long means a dead line that nobody notices. The result is remembered per kind of network.
 */
internal class KeepaliveTuner(saved: Map<NetworkKind, Learned> = emptyMap()) {
    /** What is known about a kind of network: the interval in use and the one that was too long, with its time. */
    data class Learned(val sec: Int = START, val tooLong: Int? = null, val tooLongAt: Long = 0)

    private val learned = HashMap(saved)
    private val survivals = HashMap<NetworkKind, Int>()

    /** The interval to ask the server for. */
    fun ask(kind: NetworkKind): Int = of(kind).sec

    /** Everything learned so far, to be stored. */
    fun snapshot(): Map<NetworkKind, Learned> = HashMap(learned)

    /**
     * The server was heard after [idleSec] seconds of silence, so the network keeps a line at least that long.
     * Returns true when the interval was raised.
     */
    fun survived(kind: NetworkKind, idleSec: Long, wallMs: Long): Boolean {
        val now = of(kind)
        if (idleSec < now.sec * 9 / 10) return false
        val count = (survivals[kind] ?: 0) + 1
        survivals[kind] = count
        if (count < SURVIVALS_TO_RAISE) return false
        val next = STEPS.firstOrNull { it > now.sec } ?: return false
        val forbidden = now.tooLong != null && next >= now.tooLong && wallMs - now.tooLongAt < FORGET_MS
        if (forbidden) return false
        survivals[kind] = 0
        learned[kind] = now.copy(sec = next, tooLong = now.tooLong?.takeIf { next < it })
        return true
    }

    /** The line turned out to be dead without any sign of a network change. One step back. */
    fun died(kind: NetworkKind, wallMs: Long) {
        val now = of(kind)
        survivals[kind] = 0
        learned[kind] = Learned(STEPS.lastOrNull { it < now.sec } ?: STEPS.first(), now.sec, wallMs)
    }

    private fun of(kind: NetworkKind) = learned[kind] ?: Learned()

    companion object {
        const val START = 240
        private const val SURVIVALS_TO_RAISE = 3
        private const val FORGET_MS = 7 * 24 * 3600_000L

        /** Not longer: a dead line has to be noticed within the ten minutes that a siren waits for it. */
        private val STEPS = listOf(60, 120, 180, 240, 300, 360, 420, 480)

        /** What was learned as one line of text, for example `wifi:300:360:1767085200000`. */
        fun write(learned: Map<NetworkKind, Learned>): String =
            learned.entries.joinToString(" ") { (kind, l) -> "${kind.id}:${l.sec}:${l.tooLong ?: 0}:${l.tooLongAt}" }

        /** Reads it back. Whatever makes no sense is left out. */
        fun read(text: String?): Map<NetworkKind, Learned> = text.orEmpty().split(' ').mapNotNull { part ->
            val fields = part.split(':')
            val kind = NetworkKind.entries.firstOrNull { it.id == fields[0] } ?: return@mapNotNull null
            val sec = fields.getOrNull(1)?.toIntOrNull()?.takeIf { it in STEPS } ?: return@mapNotNull null
            kind to Learned(sec, fields.getOrNull(2)?.toIntOrNull()?.takeIf { it > 0 }, fields.getOrNull(3)?.toLongOrNull() ?: 0)
        }.toMap()
    }
}
