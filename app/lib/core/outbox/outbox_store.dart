import 'dart:convert';

import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/outbox/outbox.dart';
import 'package:fambrella/core/storage/app_database.dart';

abstract interface class OutboxStore {
  Future<List<OutboxItem>> all();

  /// Adds or replaces, keeping the original place in the order.
  Future<void> save(OutboxItem item);
  Future<void> remove(String id);
  Future<void> clear();
}

class DatabaseOutboxStore implements OutboxStore {
  DatabaseOutboxStore(this._database);

  final AppDatabase _database;

  static Json? _object(Object? text) =>
      text == null ? null : jsonDecode(text as String) as Json;

  @override
  Future<List<OutboxItem>> all() async => [
    for (final row in await _database.db.query('outbox', orderBy: 'seq'))
      OutboxItem(
        id: row['id']! as String,
        queue: row['queue']! as String,
        method: row['method']! as String,
        path: row['path']! as String,
        body: _object(row['body']),
        file: switch (_object(row['file'])) {
          final json? => OutboxFile.fromJson(json),
          _ => null,
        },
        createdAt: DateTime.fromMillisecondsSinceEpoch(row['created']! as int),
        attempts: row['attempts']! as int,
        failed: row['failed'] as String?,
        lasts: switch (row['lasts']) {
          final int ms => Duration(milliseconds: ms),
          _ => null,
        },
        asksWhenLate: row['asks'] == 1,
      ),
  ];

  @override
  Future<void> save(OutboxItem item) async {
    final values = {
      'id': item.id,
      'queue': item.queue,
      'method': item.method,
      'path': item.path,
      'body': item.body == null ? null : jsonEncode(item.body),
      'file': item.file == null ? null : jsonEncode(item.file),
      'created': item.createdAt.millisecondsSinceEpoch,
      'attempts': item.attempts,
      'failed': item.failed,
      'lasts': item.lasts?.inMilliseconds,
      'asks': item.asksWhenLate ? 1 : 0,
    };
    final changed = await _database.db.update(
      'outbox',
      values,
      where: 'id = ?',
      whereArgs: [item.id],
    );
    if (changed == 0) await _database.db.insert('outbox', values);
  }

  @override
  Future<void> remove(String id) =>
      _database.db.delete('outbox', where: 'id = ?', whereArgs: [id]);

  @override
  Future<void> clear() => _database.db.delete('outbox');
}

/// For tests. Like the database it takes only what JSON can carry.
class MemoryOutboxStore implements OutboxStore {
  final _items = <String, OutboxItem>{};

  @override
  Future<List<OutboxItem>> all() async => _items.values.toList();

  @override
  Future<void> save(OutboxItem item) async => _items[item.id] = item.copyWith(
    body: DatabaseOutboxStore._object(
      item.body == null ? null : jsonEncode(item.body),
    ),
  );

  @override
  Future<void> remove(String id) async => _items.remove(id);

  @override
  Future<void> clear() async => _items.clear();
}
