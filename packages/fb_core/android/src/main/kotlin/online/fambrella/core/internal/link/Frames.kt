package online.fambrella.core.internal.link

/**
 * What the server has sent and nobody has looked at yet. An emergency overtakes the rest: after a night without internet
 * everything comes at once, and each of these takes its time on a slow phone.
 */
internal class Frames {
    private val urgent = ArrayDeque<String>()
    private val rest = ArrayDeque<String>()

    @Synchronized
    fun add(text: String, first: Boolean) = (if (first) urgent else rest).addLast(text)

    /** The next one. There has to be one, so ask once for each that was added. */
    @Synchronized
    fun next(): String = urgent.removeFirstOrNull() ?: rest.removeFirst()

    companion object {
        /**
         * Whether an envelope is critical, without reading all of it. Text that somebody has written cannot contain this,
         * because its quotation marks are escaped. A server that writes blanks here only costs us the shortcut.
         */
        fun isUrgent(text: String): Boolean = "\"priority\":\"critical\"" in text
    }
}
