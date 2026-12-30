import 'package:fambrella/core/outbox/outbox.dart';
import 'package:fambrella/core/outbox/outbox_store.dart';
import 'package:fambrella/core/storage/app_database.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

/// The database as it was before a write could be too late.
Future<void> _first(Database db, int version) async {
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
      failed TEXT
    )''');
  await db.insert('outbox', {
    'id': 'old',
    'queue': 'lists',
    'method': 'POST',
    'path': '/lists',
    'body': '{"id":"old"}',
    'created': 0,
  });
}

void main() {
  sqfliteFfiInit();
  final open = databaseFactoryFfiNoIsolate.openDatabase;
  final written = DateTime(2026, 12, 30, 9);

  final message = OutboxItem(
    id: 'message',
    queue: 'chat',
    method: 'POST',
    path: '/chat',
    body: const {'id': 'message'},
    createdAt: written,
    lasts: const Duration(hours: 24),
    asksWhenLate: true,
  );

  void expectSame(OutboxItem found) {
    expect(found.body, message.body);
    expect(found.createdAt, written);
    expect(found.lasts, message.lasts);
    expect(found.asksWhenLate, isTrue);
    expect(found.isLate(written.add(const Duration(hours: 23))), isFalse);
    expect(found.isLate(written.add(const Duration(hours: 24))), isTrue);
  }

  test('keeps for how long a write is true', () async {
    final db = await open(
      inMemoryDatabasePath,
      options: OpenDatabaseOptions(version: 1, onCreate: AppDatabase.create),
    );
    addTearDown(db.close);
    final store = DatabaseOutboxStore(AppDatabase(db));
    await store.save(message);
    await store.save(message.copyWith(attempts: 3));
    final found = (await store.all()).single;
    expect(found.attempts, 3);
    expectSame(found);
  });

  test('loses nothing that waits when the app is updated', () async {
    final db = await open(
      inMemoryDatabasePath,
      options: OpenDatabaseOptions(version: 1, onCreate: _first),
    );
    addTearDown(db.close);
    await AppDatabase.upgrade(db, 1, 2);
    final store = DatabaseOutboxStore(AppDatabase(db));
    await store.save(message);
    final [old, found] = await store.all();
    expect(old.id, 'old');
    expect(old.isLate(DateTime(2100)), isFalse);
    expectSame(found);
  });
}
