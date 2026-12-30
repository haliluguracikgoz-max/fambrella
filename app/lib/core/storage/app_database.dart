import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

/// The one small database of the app: saved answers, waiting writes, settings.
/// Everything in it can be deleted; the truth lives on the server.
class AppDatabase {
  AppDatabase(this.db);

  static const _version = 2;

  static Future<AppDatabase> open() async {
    final path = p.join(await getDatabasesPath(), 'fambrella.db');
    Future<Database> attempt() => openDatabase(
      path,
      version: _version,
      onCreate: create,
      onUpgrade: upgrade,
    );
    try {
      return AppDatabase(await attempt());
    } on DatabaseException {
      // Damaged: start with an empty one instead of not starting at all.
      await deleteDatabase(path);
      return AppDatabase(await attempt());
    }
  }

  static Future<void> create(Database db, [int version = _version]) async {
    await db.execute(
      'CREATE TABLE cache (key TEXT PRIMARY KEY, json TEXT NOT NULL, at INTEGER NOT NULL)',
    );
    await db.execute(
      'CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)',
    );
    await db.execute('''
      CREATE TABLE outbox (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        queue TEXT NOT NULL,
        method TEXT NOT NULL,
        path TEXT NOT NULL,
        body TEXT,
        file TEXT,
        created INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        failed TEXT,
        lasts INTEGER,
        asks INTEGER NOT NULL DEFAULT 0
      )''');
  }

  static Future<void> upgrade(Database db, int from, int to) async {
    if (from < 2) {
      await db.execute('ALTER TABLE outbox ADD COLUMN lasts INTEGER');
      await db.execute(
        'ALTER TABLE outbox ADD COLUMN asks INTEGER NOT NULL DEFAULT 0',
      );
    }
  }

  final Database db;
}
