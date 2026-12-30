package online.fambrella.core.internal.store

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch

/** One line of the diary: times and reasons only, never contents. */
internal data class DiaryEntry(val at: Long, val event: String, val detail: String)

/** Writes a line into the diary. Safe from any thread. */
internal interface Notes {
    /** [detail] is a reason or a number, never anything about a person. */
    fun note(event: String, detail: String = "")
}

/** Where the diary is kept. */
internal interface DiaryStore {
    suspend fun add(entry: DiaryEntry)
    suspend fun newest(limit: Int): List<DiaryEntry>
}

/**
 * Remembers when the connection stood and why it did not, for "Koruma durumu" and for testers. Writing never blocks
 * and never fails.
 */
internal class Diary(private val store: DiaryStore, private val now: () -> Long, private val also: (DiaryEntry) -> Unit = {}) : Notes {
    private val waiting = Channel<DiaryEntry>(200)

    /** Starts writing. */
    fun start(scope: CoroutineScope) {
        scope.launch { for (entry in waiting) runCatching { store.add(entry) } }
    }

    override fun note(event: String, detail: String) {
        val entry = DiaryEntry(now(), event, detail.take(200))
        waiting.trySend(entry)
        also(entry)
    }

    /** The newest lines first. */
    suspend fun read(limit: Int = 200): List<DiaryEntry> = runCatching { store.newest(limit) }.getOrDefault(emptyList())
}
