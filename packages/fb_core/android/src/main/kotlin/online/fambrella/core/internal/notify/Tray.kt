package online.fambrella.core.internal.notify

import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * What lies in the list of notifications, everything below the heading of its group, see [Bundles].
 *
 * Android does what it is told some milliseconds later, and with a heading it takes away whatever still lies below. So
 * this remembers what was done a moment ago, and a heading goes only when it is certain that nothing is left. Knows no
 * Android.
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
        fun heading(group: String, newest: N, timeoutMs: Long): N

        /** Milliseconds since the phone was switched on. */
        fun elapsed(): Long

        /** Milliseconds since 1970. */
        fun wall(): Long
    }

    /** What this process did a moment ago. Without an [item] it has taken something away. */
    private class Done<N>(val item: Item<N>?, val at: Long)

    private val done = HashMap<String, Done<N>>()
    private val settling = HashMap<String, Job>()
    private val lock = ReentrantLock(true)

    /** Everything that lies there, without the headings. */
    fun items(): List<Item<N>> = lock.withLock { all(android.active().orEmpty()).filterNot { Bundles.isHeading(it.tag) } }

    /** What lies there under a tag, or null. */
    operator fun get(tag: String): Item<N>? = items().firstOrNull { it.tag == tag }

    /** Shows something, in place of whatever has the same tag. [choose] says what, knowing everything that lies there. */
    fun put(tag: String, choose: (List<Item<N>>) -> N): Unit = lock.withLock {
        val all = all(android.active().orEmpty())
        val notification = choose(all)
        Bundles.surplus(all.filter { it.tag != tag }).forEach(::takeNow)
        val place = android.place(notification)
        fun head(timeoutMs: Long) = show(place.group, android.heading(place.group, notification, timeoutMs))
        val heading = all.firstOrNull { it.tag == place.group }
        // One that ends soon would take the new one away with it, also one that Android has not got to yet.
        val ends = listOfNotNull(heading, done[place.group]?.item).any { it.place.timeoutMs != 0L }
        if (ends) head(0)
        show(tag, notification)
        if (place.group !in Bundles.shared) {
            if (place.timeoutMs != 0L || !ends) head(place.timeoutMs)
        } else if (heading == null && !ends) {
            head(0)
        }
        settleSoon(place.group)
        // Something that has been answered may move from its own place to the news.
        all.firstOrNull { it.tag == tag }?.place?.group?.takeIf { it != place.group }?.let { settleSoon(it) }
    }

    /** Takes something away. */
    fun take(tag: String) {
        lock.withLock { takeNow(tag) }
    }

    private fun takeNow(tag: String) {
        val group = all(android.active().orEmpty()).firstOrNull { it.tag == tag }?.place?.group
        hide(tag)
        hide(Bundles.alone(tag))
        if (group == null || group !in Bundles.shared) return
        settle(group)
        settleSoon(group)
    }

    /** Takes everything away, except the permanent notification of the service. */
    fun clear(): Unit = lock.withLock {
        settling.values.forEach(Job::cancel)
        settling.clear()
        for (item in all(android.active().orEmpty())) done[item.tag] = Done(null, android.elapsed())
        android.removeAll()
    }

    /** Brings a heading in line with what lies below it. */
    private fun settle(group: String) {
        val shown = android.active() ?: return
        val all = all(shown)
        val heading = all.firstOrNull { it.tag == group }
        val below = all.filter { it.tag != group && it.place.group == group }
        // As long as something is on its way that Android has not got to yet, the heading stays.
        val sure = done.values.mapNotNull { it.item }.filter { it.tag != group && it.place.group == group }
            .all { mine -> shown.any { it.tag == mine.tag && it.place == mine.place && it.shownAt >= mine.shownAt } }
        val timeoutMs = if (sure) Bundles.endsIn(below, android.wall()) else 0
        if (below.isEmpty()) {
            if (heading != null && sure) hide(group)
        } else if (heading == null || heading.place.timeoutMs != 0L || timeoutMs != 0L) {
            show(group, android.heading(group, below.maxBy { it.shownAt }.notification, timeoutMs))
            // Somebody may have wiped the last one away in this very moment.
            if (timeoutMs == 0L) settleSoon(group)
        }
        if (!sure) {
            settleSoon(group)
        } else if (timeoutMs == 0L && group !in settling) {
            // The others may be gone by the time this one goes.
            below.filter { it.place.timeoutMs != 0L }.minOfOrNull { it.shownAt + it.place.timeoutMs }
                ?.let { settleSoon(group, (it - android.wall()).coerceAtLeast(0)) }
        }
    }

    private fun settleSoon(group: String, afterMs: Long = 0) {
        val job = scope.launch {
            delay(afterMs + SETTLE_MS)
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

    private fun show(tag: String, notification: N) {
        android.show(tag, notification)
        done[tag] = Done(Item(tag, android.wall(), android.place(notification), notification), android.elapsed())
    }

    private fun hide(tag: String) {
        android.remove(tag)
        done[tag] = Done(null, android.elapsed())
    }

    /** What Android has [shown], and what it is still to do. */
    private fun all(shown: List<Item<N>>): List<Item<N>> {
        val now = android.elapsed()
        done.values.removeAll { now - it.at > SURE_MS }
        val fresh = done.filterValues { now - it.at < BEHIND_MS }
        return shown.filter { it.tag !in fresh } + fresh.values.mapNotNull { it.item }
    }

    companion object {
        /** So long Android's own answer may be behind. */
        const val BEHIND_MS = 1_000L

        /** After this Android has done everything it was told, even right after a restart. */
        const val SURE_MS = 10_000L
        const val SETTLE_MS = 1_500L
    }
}
