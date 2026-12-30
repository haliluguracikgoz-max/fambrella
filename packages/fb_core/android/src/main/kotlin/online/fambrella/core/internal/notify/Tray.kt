package online.fambrella.core.internal.notify

import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import online.fambrella.core.internal.Lane

/**
 * What lies in the list of notifications, everything below the heading of its group, see [Bundles].
 *
 * Android does what it is told some milliseconds later, and with a heading it takes away whatever still lies below. So
 * this remembers what was done a moment ago, and a heading goes only when it is certain that nothing is left. Changes
 * beyond five a second Android drops without a word; those are made once more. That is also why a heading never gets an
 * end of its own, even above something that ends by itself: if the change that takes the end back were dropped, the
 * heading would take the next notification with it. Knows no Android.
 *
 * Safe from any thread, but every call may block for a while. The core comes through the [lane]; only the plugins call
 * directly, and because the lock is fair they wait for one piece of work at most.
 */
internal class Tray<N : Any>(private val android: Android<N>, private val scope: CoroutineScope, private val lane: Lane) {
    /** Where a notification belongs. Android removes it after [timeoutMs], 0 for never. Something [urgent] never makes room. */
    data class Place(val group: String, val timeoutMs: Long = 0, val urgent: Boolean = false)

    /** Something that lies there. [shownAt] is on the phone's clock. */
    class Item<out N>(val tag: String, val shownAt: Long, val place: Place, val notification: N)

    /** What this needs from Android. */
    interface Android<N> {
        fun show(tag: String, notification: N)
        fun remove(tag: String)
        fun removeAll()

        /** What Android says is there, or null when it does not answer. */
        fun active(): List<Item<N>>?
        fun place(notification: N): Place

        /** A heading that has nothing to say itself. [newest] is what it stands above. */
        fun heading(group: String, newest: N): N

        /** The same once more, without another sound, because Android has dropped it. */
        fun again(notification: N): N

        /** Milliseconds since the phone was switched on. */
        fun elapsed(): Long

        /** Milliseconds since 1970. */
        fun wall(): Long
    }

    /** What this process did a moment ago. Without an [item] it has taken something away. [wallAt] is just before that. */
    private class Done<N>(val item: Item<N>?, val at: Long, val wallAt: Long, val tries: Int = 1) {
        /** Android has had it in its list. When it is missing after that, somebody has wiped it away. */
        var isSeen = false
    }

    private val done = HashMap<String, Done<N>>()
    private val settling = HashMap<String, Job>()
    private val lock = ReentrantLock(true)

    /** Everything that lies there, without the headings. */
    fun items(): List<Item<N>> = lock.withLock { all(active().orEmpty()).filterNot { Bundles.isHeading(it.tag) } }

    /** What lies there under a tag, or null. */
    operator fun get(tag: String): Item<N>? = items().firstOrNull { it.tag == tag }

    /** Shows something, in place of whatever has the same tag. [choose] says what, knowing everything that lies there. */
    fun put(tag: String, choose: (List<Item<N>>) -> N): Unit = lock.withLock {
        val all = all(active().orEmpty())
        val notification = choose(all)
        // Android needs a while to hand out the whole list, so it is asked once for each notification and not more often.
        for (old in Bundles.surplus(all.filter { it.tag != tag })) {
            hideWithHeading(old, all.first { it.tag == old }.place.group)?.let(::settleSoon)
        }
        val place = android.place(notification)
        val heading = all.firstOrNull { it.tag == place.group }
        show(tag, notification)
        // An old one would soon take the new one away with it, because Android ends everything after three days.
        if (heading == null || android.wall() - heading.shownAt > OLD_MS) show(place.group, android.heading(place.group, notification))
        settleSoon(place.group)
        // Something that has been answered may move from its own place to the news.
        all.firstOrNull { it.tag == tag }?.place?.group?.takeIf { it != place.group }?.let { settleSoon(it) }
    }

    /** Takes something away. */
    fun take(tag: String) {
        lock.withLock { takeNow(tag) }
    }

    private fun takeNow(tag: String) {
        val group = hideWithHeading(tag, all(active().orEmpty()).firstOrNull { it.tag == tag }?.place?.group) ?: return
        settle(group)
        settleSoon(group)
    }

    /** Returns the [group] when others share its heading, which still has to be looked after. */
    private fun hideWithHeading(tag: String, group: String?): String? {
        hide(tag)
        hide(Bundles.alone(tag))
        return group?.takeIf { it in Bundles.shared }
    }

    /** Looks after the headings that were left behind by the process before this one. */
    fun tidy(): Unit = lock.withLock {
        for (item in active().orEmpty()) if (Bundles.isHeading(item.tag)) settleSoon(item.tag)
    }

    /** Takes everything away, except the permanent notification of the service. */
    fun clear(): Unit = lock.withLock {
        settling.values.forEach(Job::cancel)
        settling.clear()
        for (item in all(active().orEmpty())) done[item.tag] = Done(null, android.elapsed(), android.wall())
        android.removeAll()
    }

    /** Brings a heading in line with what lies below it. */
    private fun settle(group: String) {
        val shown = active() ?: return
        for (mine in done.values.toList()) {
            val item = mine.item?.takeIf { it.place.group == group && endOf(it) > android.wall() } ?: continue
            if (mine.tries == TRIES || android.elapsed() - mine.at < SETTLE_MS) continue
            if (isMissing(shown.firstOrNull { it.tag == item.tag }, mine)) show(item.tag, android.again(item.notification), mine.tries + 1)
        }
        val all = all(shown)
        val heading = all.firstOrNull { it.tag == group }
        val below = all.filter { it.tag != group && it.place.group == group }
        // As long as something is on its way that Android has not got to yet, the heading stays.
        val sure = done.values.mapNotNull { it.item }.filter { it.tag != group && it.place.group == group }
            .all { mine -> endOf(mine) <= android.wall() || shown.any { it.tag == mine.tag && it.shownAt >= mine.shownAt } }
        if (below.isEmpty()) {
            if (heading != null && sure) hide(group)
        } else if (heading == null) {
            show(group, android.heading(group, below.maxBy { it.shownAt }.notification))
            // Somebody may have wiped the last one away in this very moment.
            settleSoon(group)
        }
        if (!sure) {
            settleSoon(group)
        } else if (group !in settling && below.isNotEmpty()) {
            val restMs = below.minOf(::endOf) - android.wall()
            if (restMs < THREE_DAYS_MS) settleSoon(group, if (restMs > 0) restMs + GONE_MS else SETTLE_MS)
        }
    }

    /** When Android takes it away by itself. */
    private fun endOf(item: Item<N>): Long = if (item.place.timeoutMs == 0L) Long.MAX_VALUE else item.shownAt + item.place.timeoutMs

    private fun settleSoon(group: String, afterMs: Long = SETTLE_MS) {
        val job = scope.launch {
            delay(afterMs)
            lane.run(first = false) {
                lock.withLock {
                    // Somebody else may have planned it anew while this waited for its turn.
                    if (isActive) {
                        settling.remove(group)
                        settle(group)
                    }
                }
            }
        }
        settling.put(group, job)?.cancel()
    }

    private fun show(tag: String, notification: N, tries: Int = 1) {
        val wall = android.wall()
        android.show(tag, notification)
        done[tag] = Done(Item(tag, wall, android.place(notification), notification), android.elapsed(), wall, tries)
    }

    private fun hide(tag: String) {
        val wall = android.wall()
        android.remove(tag)
        done[tag] = Done(null, android.elapsed(), wall)
    }

    /** Since Android 16 everything without an end of its own gets one after three days. For us that is no end. */
    private fun active(): List<Item<N>>? = android.active()
        ?.map { if (it.place.timeoutMs < THREE_DAYS_MS) it else Item(it.tag, it.shownAt, it.place.copy(timeoutMs = 0), it.notification) }
        ?.onEach { item -> done[item.tag]?.let { if (item.shownAt >= it.wallAt) it.isSeen = true } }

    /** What Android has [shown], and what it is still to do. */
    private fun all(shown: List<Item<N>>): List<Item<N>> {
        val now = android.elapsed()
        done.values.removeAll { now - it.at > SURE_MS }
        val byTag = shown.associateBy { it.tag }
        val mine = done.filter { (tag, it) -> now - it.at < BEHIND_MS || isMissing(byTag[tag], it) }
        return shown.filter { it.tag !in mine } + mine.values.mapNotNull { it.item }
    }

    /** True when Android still has what was there before, or has never had it. */
    private fun isMissing(shown: Item<N>?, mine: Done<N>) =
        if (shown == null) mine.item != null && !mine.isSeen else shown.shownAt < mine.wallAt

    companion object {
        /** So long Android's own answer may be behind. */
        const val BEHIND_MS = 1_000L

        /** After this Android has done everything it was told, even right after a restart. */
        const val SURE_MS = 10_000L
        const val SETTLE_MS = 1_500L

        /** So often the same is shown at most. Android may refuse it for good, when the person has forbidden it meanwhile. */
        private const val TRIES = 5

        /** So long after its end something is really gone. */
        private const val GONE_MS = 300L
        private const val THREE_DAYS_MS = 3 * 24 * 60 * 60_000L
        private const val OLD_MS = THREE_DAYS_MS / 3
    }
}
