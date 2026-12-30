package online.fambrella.core.internal.notify

import online.fambrella.core.FbChannel
import online.fambrella.core.Ring
import online.fambrella.core.internal.notify.Tray.Item

/**
 * What lies together in the list of notifications.
 *
 * Android bundles by itself whatever has no group with a heading, since version 16 from the second notification on,
 * and in a bundle an SOS is one line without its buttons. It does the same with all small groups as soon as an app has
 * six of them. So everything gets a group with a heading: news share three, and what waits for the person stands
 * alone, in a group of one, which Android shows like any other notification.
 */
internal object Bundles {
    private const val CHAT = "fambrella.chat"
    private const val HEALTH = "fambrella.health"
    private const val NEWS = "fambrella.news"
    private const val ONE = "fambrella.one:"

    /** The groups that several notifications share. */
    val shared = setOf(CHAT, HEALTH, NEWS)

    /** The shared group of a notification, or null when it stands alone. [asks]: it has buttons to answer with. */
    fun of(channel: FbChannel, ring: Ring, asks: Boolean): String? = if (ring != Ring.Channel) null else when (channel) {
        FbChannel.Chat -> CHAT
        FbChannel.Meds, FbChannel.Mood -> HEALTH
        FbChannel.Arrivals, FbChannel.Calendar, FbChannel.Lists, FbChannel.Family -> NEWS
        FbChannel.Sos, FbChannel.Siren, FbChannel.Checkin, FbChannel.Safety -> if (asks) null else NEWS
        FbChannel.Service, FbChannel.Health -> null
    }

    /** The group of what stands alone. */
    fun alone(tag: String): String = ONE + tag

    /** True for the tag of a heading, which is the name of its group. */
    fun isHeading(tag: String): Boolean = tag in shared || tag.startsWith(ONE)

    /** After how many milliseconds Android has removed everything in [below]; 0 when something of it stays. */
    fun endsIn(below: Collection<Item<*>>, now: Long): Long =
        if (below.isEmpty() || below.any { it.place.timeoutMs <= 0 }) 0
        else (below.maxOf { it.shownAt + it.place.timeoutMs } - now).coerceAtLeast(1)

    /**
     * What has to go before the next one comes: Android drops everything of an app beyond 50 notifications, even an
     * SOS. Long before that the oldest news goes, then the oldest of the rest, but never an emergency.
     */
    fun surplus(lying: Collection<Item<*>>): List<String> {
        val most = lying.size - FULL
        if (most < 0) return emptyList()
        return lying.filter { !isHeading(it.tag) && !it.place.urgent }
            .sortedWith(compareBy({ it.place.group != NEWS }, { it.shownAt })).take(most + 1).map { it.tag }
    }

    /** With this many, headings included, the list is full. */
    const val FULL = 40
}
