import 'dart:convert';

import 'package:fambrella/core/storage/app_database.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:sqflite/sqflite.dart';

typedef CacheEntry = ({Object? json, DateTime at});

/// The last answer of the server for every address.
abstract interface class CacheStore {
  Future<CacheEntry?> read(String key);
  Future<void> write(String key, Object? json, DateTime at);
  Future<void> remove(String key);
  Future<void> clear();
}

class DatabaseCacheStore implements CacheStore {
  DatabaseCacheStore(this._database);

  final AppDatabase _database;

  @override
  Future<CacheEntry?> read(String key) async {
    final rows = await _database.db.query(
      'cache',
      where: 'key = ?',
      whereArgs: [key],
    );
    if (rows.isEmpty) return null;
    return (
      json: jsonDecode(rows.single['json']! as String) as Object?,
      at: DateTime.fromMillisecondsSinceEpoch(rows.single['at']! as int),
    );
  }

  @override
  Future<void> write(String key, Object? json, DateTime at) =>
      _database.db.insert('cache', {
        'key': key,
        'json': jsonEncode(json),
        'at': at.millisecondsSinceEpoch,
      }, conflictAlgorithm: ConflictAlgorithm.replace);

  @override
  Future<void> remove(String key) =>
      _database.db.delete('cache', where: 'key = ?', whereArgs: [key]);

  @override
  Future<void> clear() => _database.db.delete('cache');
}

/// For tests. Like the database it takes only what JSON can carry.
class MemoryCacheStore implements CacheStore {
  final _entries = <String, ({String json, DateTime at})>{};

  @override
  Future<CacheEntry?> read(String key) async => switch (_entries[key]) {
    final entry? => (json: jsonDecode(entry.json) as Object?, at: entry.at),
    null => null,
  };

  @override
  Future<void> write(String key, Object? json, DateTime at) async =>
      _entries[key] = (json: jsonEncode(json), at: at);

  @override
  Future<void> remove(String key) async => _entries.remove(key);

  @override
  Future<void> clear() async => _entries.clear();
}

final cacheStoreProvider = Provider<CacheStore>((ref) => MemoryCacheStore());
