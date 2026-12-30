package online.fambrella.core.internal.store

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import java.io.File
import java.time.Instant
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import online.fambrella.core.parseJsonObject
import online.fambrella.core.internal.inbox.InboxStore
import online.fambrella.core.internal.queue.OutCall
import online.fambrella.core.internal.queue.OutboxStore
import online.fambrella.core.internal.remind.ReminderState
import online.fambrella.core.internal.remind.ReminderStore

/**
 * The database of the core: calls that wait, envelopes that were received, reminders and the diary. Contents are
 * sealed; ids and times are not. Every access happens on [io], one after the other.
 */
internal class CoreDb(context: Context, private val file: File, private val files: SealedFiles, private val io: CoroutineDispatcher) :
    OutboxStore, InboxStore, ReminderStore, DiaryStore {

    private val helper = object : SQLiteOpenHelper(context, file.path, null, 1) {
        override fun onConfigure(db: SQLiteDatabase) {
            db.enableWriteAheadLogging()
            // An SOS that was written down must still be there when the battery is pulled out a moment later.
            db.execSQL("PRAGMA synchronous=FULL")
        }

        override fun onCreate(db: SQLiteDatabase) {
            db.execSQL(
                "CREATE TABLE outbox(id INTEGER PRIMARY KEY, lane TEXT NOT NULL, path TEXT NOT NULL, body BLOB NOT NULL, " +
                    "urgent INTEGER NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL)",
            )
            db.execSQL(
                "CREATE TABLE inbox(id TEXT PRIMARY KEY, body BLOB, tries INTEGER NOT NULL DEFAULT 0, received INTEGER NOT NULL)",
            )
            db.execSQL(
                "CREATE TABLE reminders(id TEXT PRIMARY KEY, at INTEGER NOT NULL, rung INTEGER NOT NULL, last INTEGER, " +
                    "snoozed INTEGER, done INTEGER NOT NULL)",
            )
            db.execSQL("CREATE TABLE diary(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, event TEXT NOT NULL, detail TEXT NOT NULL)")
        }

        override fun onUpgrade(db: SQLiteDatabase, from: Int, to: Int) = Unit
        override fun onDowngrade(db: SQLiteDatabase, from: Int, to: Int) = Unit
    }

    private suspend fun <T> db(block: suspend (SQLiteDatabase) -> T): T = withContext(io) {
        file.parentFile?.mkdirs()
        block(helper.writableDatabase)
    }

    private inline fun <T> Cursor.rows(read: (Cursor) -> T?): List<T> = use {
        buildList { while (it.moveToNext()) read(it)?.let(::add) }
    }

    // ---------------------------------------------------------------- waiting calls

    override suspend fun load(): List<OutCall> = db { db ->
        db.rawQuery("SELECT id, lane, path, body, urgent, created, expires FROM outbox ORDER BY id", null).rows { c ->
            val body = files.open(c.getBlob(3))?.let { parseJsonObject(String(it)) } ?: return@rows null
            OutCall(c.getLong(0), c.getString(1), c.getString(2), body, c.getInt(4) == 1, c.getLong(5), c.getLong(6))
        }
    }

    override suspend fun insert(call: OutCall) {
        val body = files.seal(call.body.toString().toByteArray())
        db { db ->
            db.insertWithOnConflict(
                "outbox", null,
                ContentValues().apply {
                    put("id", call.id)
                    put("lane", call.key)
                    put("path", call.path)
                    put("body", body)
                    put("urgent", if (call.urgent) 1 else 0)
                    put("created", call.createdAt)
                    put("expires", call.expiresAt)
                },
                SQLiteDatabase.CONFLICT_REPLACE,
            )
        }
    }

    override suspend fun delete(ids: List<Long>) {
        if (ids.isNotEmpty()) db { it.execSQL("DELETE FROM outbox WHERE id IN (${ids.joinToString()})") }
    }

    // ---------------------------------------------------------------- received envelopes

    override suspend fun remember(id: String, body: JsonObject, nowMs: Long): Boolean {
        val sealed = files.seal(body.toString().toByteArray())
        return db { db ->
            db.insertWithOnConflict(
                "inbox", null,
                ContentValues().apply {
                    put("id", id)
                    put("body", sealed)
                    put("received", nowMs)
                },
                SQLiteDatabase.CONFLICT_IGNORE,
            ) != -1L
        }
    }

    override suspend fun handled(id: String) {
        db { it.execSQL("UPDATE inbox SET body = NULL WHERE id = ?", arrayOf(id)) }
    }

    override suspend fun unfinished(maxTries: Int): List<JsonObject> = db { db ->
        db.execSQL("UPDATE inbox SET body = NULL WHERE body IS NOT NULL AND tries >= $maxTries")
        db.execSQL("UPDATE inbox SET tries = tries + 1 WHERE body IS NOT NULL")
        db.rawQuery("SELECT body FROM inbox WHERE body IS NOT NULL ORDER BY received, rowid", null)
            .rows { c -> files.open(c.getBlob(0))?.let { parseJsonObject(String(it)) } }
    }

    // ---------------------------------------------------------------- reminders

    override suspend fun loadStates(): List<ReminderState> = db { db ->
        db.rawQuery("SELECT id, at, rung, last, snoozed, done FROM reminders", null).rows { c ->
            ReminderState(
                id = c.getString(0),
                at = Instant.ofEpochMilli(c.getLong(1)),
                rung = c.getInt(2),
                lastRungAt = if (c.isNull(3)) null else Instant.ofEpochMilli(c.getLong(3)),
                snoozedUntil = if (c.isNull(4)) null else Instant.ofEpochMilli(c.getLong(4)),
                done = c.getInt(5) == 1,
            )
        }
    }

    override suspend fun save(states: List<ReminderState>, gone: List<String>) {
        if (states.isEmpty() && gone.isEmpty()) return
        db { db ->
            db.beginTransaction()
            try {
                for (id in gone) db.delete("reminders", "id = ?", arrayOf(id))
                for (s in states) {
                    db.insertWithOnConflict(
                        "reminders", null,
                        ContentValues().apply {
                            put("id", s.id)
                            put("at", s.at.toEpochMilli())
                            put("rung", s.rung)
                            put("last", s.lastRungAt?.toEpochMilli())
                            put("snoozed", s.snoozedUntil?.toEpochMilli())
                            put("done", if (s.done) 1 else 0)
                        },
                        SQLiteDatabase.CONFLICT_REPLACE,
                    )
                }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
        }
    }

    // ---------------------------------------------------------------- diary

    override suspend fun add(entry: DiaryEntry) {
        db { it.execSQL("INSERT INTO diary(at, event, detail) VALUES(?, ?, ?)", arrayOf<Any>(entry.at, entry.event, entry.detail)) }
    }

    override suspend fun newest(limit: Int): List<DiaryEntry> = db { db ->
        db.rawQuery("SELECT at, event, detail FROM diary ORDER BY id DESC LIMIT $limit", null)
            .rows { DiaryEntry(it.getLong(0), it.getString(1), it.getString(2)) }
    }

    // ---------------------------------------------------------------- care

    /** Throws away what is of no use any more. */
    suspend fun prune(nowMs: Long) = db {
        it.execSQL("DELETE FROM inbox WHERE received < ?", arrayOf<Any>(nowMs - INBOX_MS))
        it.execSQL("DELETE FROM diary WHERE id <= (SELECT COALESCE(MAX(id), 0) FROM diary) - $DIARY_ROWS")
    }

    /** Deletes everything. The next access starts with an empty database. */
    suspend fun wipe() = withContext(io) {
        helper.close()
        SQLiteDatabase.deleteDatabase(file)
        Unit
    }

    private companion object {
        /** Longer than any envelope lives, so that a late repetition is recognised. */
        const val INBOX_MS = 14 * 24 * 3600_000L
        const val DIARY_ROWS = 500
    }
}
