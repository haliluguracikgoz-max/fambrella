package online.fambrella.core.internal.queue

import kotlinx.serialization.json.JsonObject
import online.fambrella.core.Delivery
import online.fambrella.core.HttpResult

/** One call that waits. Times are milliseconds on the server's clock. */
internal data class OutCall(
    val id: Long,
    val key: String,
    val path: String,
    val body: JsonObject,
    val urgent: Boolean,
    val createdAt: Long,
    val expiresAt: Long,
) {
    /** Leaves out the content, so that it cannot end up in a log. */
    override fun toString() = "OutCall($id, $path)"
}

/** Where waiting calls are kept. */
internal interface OutboxStore {
    /** Everything that waits, oldest first. */
    suspend fun load(): List<OutCall>
    suspend fun insert(call: OutCall)
    suspend fun delete(ids: List<Long>)
}

/**
 * The order in which waiting calls are sent. Knows no Android, no threads and no clock; one owner calls it.
 *
 * - Calls with the same key go strictly one after the other; different keys never wait for each other.
 * - Urgent calls have places of their own, so a slow upload can never hold up an emergency.
 */
internal class QueueRules(private val random: () -> Double = Math::random) {
    private class Item(val call: OutCall) {
        var attempts = 0
        var nextAt = Long.MIN_VALUE
        var flying = false
    }

    private val items = LinkedHashMap<Long, Item>()

    val size: Int get() = items.size

    /** True while something urgent waits. */
    val hasUrgent: Boolean get() = items.values.any { it.call.urgent }

    /** True while something is on its way. */
    val hasFlying: Boolean get() = items.values.any { it.flying }

    /** True when something has been tried in vain, so that help from outside is worth asking for. */
    val hasTrouble: Boolean get() = items.values.any { it.attempts > 0 }

    /** Adds a call and returns the ones it makes superfluous. */
    fun add(call: OutCall, replace: Boolean): List<OutCall> {
        val superfluous = if (replace) dropWaiting { it.key == call.key } else emptyList()
        items[call.id] = Item(call)
        val tooMany = items.size - LIMIT
        if (tooMany <= 0) return superfluous
        val oldest = items.values.filter { !it.call.urgent && !it.flying }.take(tooMany).map { it.call.id }.toSet()
        return superfluous + dropWaiting { it.id in oldest }
    }

    /** True while a call with this key waits or is on its way. */
    fun contains(key: String): Boolean = items.values.any { it.call.key == key }

    /** Removes the calls with this key that are not on their way already. */
    fun cancel(key: String): List<OutCall> = dropWaiting { it.key == key }

    /** Removes the calls that are too late now. */
    fun expire(serverNow: Long): List<OutCall> = dropWaiting { it.expiresAt <= serverNow }

    /** The calls to send now; they count as on their way until [done] or [again]. Without a network only urgent ones try. */
    fun take(now: Long, online: Boolean): List<OutCall> {
        val due = heads().filter { it.nextAt <= now }
        val urgent = due.filter { it.call.urgent }.take(freePlaces(urgent = true))
        val normal = if (online) due.filter { !it.call.urgent }.take(freePlaces(urgent = false)) else emptyList()
        return (urgent + normal).map {
            it.flying = true
            it.call
        }
    }

    /** The call is finished. Returns false when it had been given up meanwhile. */
    fun done(id: Long): Boolean = items.remove(id) != null

    /** The call has to be sent again, not before [afterMs] when the server asked for that. */
    fun again(id: Long, now: Long, afterMs: Long? = null) {
        val item = items[id] ?: return
        val delays = if (item.call.urgent) URGENT_S else NORMAL_S
        val base = delays[item.attempts.coerceAtMost(delays.lastIndex)] * 1000L
        item.attempts++
        item.flying = false
        item.nextAt = now + maxOf(base + (base * 0.25 * random()).toLong(), afterMs ?: 0)
    }

    /** The way is free again: everything may be tried at once. */
    fun retryNow() {
        for (item in items.values) {
            item.nextAt = Long.MIN_VALUE
            item.attempts = 0
        }
    }

    /** When [take] is worth calling again, or null when only an answer, a new call or a network can change something. */
    fun nextAt(online: Boolean): Long? = heads()
        .filter { (online || it.call.urgent) && freePlaces(it.call.urgent) > 0 }
        .minOfOrNull { it.nextAt }

    /** Forgets everything, also what is on its way. */
    fun clear(): List<OutCall> = items.values.map { it.call }.also { items.clear() }

    /** The first call of every key, unless it is on its way. */
    private fun heads(): List<Item> {
        val seen = HashSet<String>()
        return items.values.filter { seen.add(it.call.key) && !it.flying }
    }

    private fun freePlaces(urgent: Boolean): Int =
        (if (urgent) URGENT_PLACES else NORMAL_PLACES) - items.values.count { it.flying && it.call.urgent == urgent }

    private fun dropWaiting(which: (OutCall) -> Boolean): List<OutCall> {
        val gone = items.values.filter { !it.flying && which(it.call) }.map { it.call }
        gone.forEach { items.remove(it.id) }
        return gone
    }

    companion object {
        /** More than this can only be a mistake somewhere; the oldest unimportant ones are given up. */
        const val LIMIT = 1000
        private const val URGENT_PLACES = 4
        private const val NORMAL_PLACES = 3
        private val URGENT_S = intArrayOf(1, 2, 3, 5, 5, 10, 10, 15, 30)
        private val NORMAL_S = intArrayOf(2, 5, 15, 30, 60, 120, 300, 600, 900)

        /** What an answer means for a waiting call: its end, or null when it has to be sent again. */
        fun verdict(result: HttpResult): Delivery? = when (result) {
            is HttpResult.Ok -> Delivery.Delivered(result.body)
            is HttpResult.Refused -> when {
                // Whoever answers without our error format is not our server but something in between, for example
                // the host while the server starts. That must never be the end of an SOS.
                result.error == null -> null
                result.code == 401 || result.code == 408 || result.code == 425 || result.code == 429 -> null
                result.code >= 500 -> null
                else -> Delivery.Refused(result.code, result.error, result.message)
            }
            is HttpResult.Unreachable -> null
        }
    }
}
