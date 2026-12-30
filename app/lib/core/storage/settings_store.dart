import 'package:fambrella/core/storage/app_database.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:sqflite/sqflite.dart';

/// Small settings that are known from the first frame on.
///
/// Keys that start with `user.` belong to the signed-in person and are forgotten at
/// sign-out; all others stay with the phone.
class SettingsStore {
  SettingsStore._(this._db, this._values);

  /// Only in memory, for tests.
  SettingsStore.memory([Map<String, String>? values])
    : _db = null,
      _values = {...?values};

  static Future<SettingsStore> load(AppDatabase database) async {
    final rows = await database.db.query('settings');
    return SettingsStore._(database.db, {
      for (final row in rows)
        if (row['value'] is String)
          row['key']! as String: row['value']! as String,
    });
  }

  final Database? _db;
  final Map<String, String> _values;

  String? operator [](String key) => _values[key];

  Future<void> set(String key, String? value) async {
    if (value == null) {
      _values.remove(key);
      await _db?.delete('settings', where: 'key = ?', whereArgs: [key]);
      return;
    }
    _values[key] = value;
    await _db?.insert('settings', {
      'key': key,
      'value': value,
    }, conflictAlgorithm: ConflictAlgorithm.replace);
  }

  Future<void> forgetPersonal() async {
    _values.removeWhere((key, _) => key.startsWith('user.'));
    await _db?.delete('settings', where: "key LIKE 'user.%'");
  }
}

/// Set once in `main`.
final settingsStoreProvider = Provider<SettingsStore>(
  (ref) => throw UnimplementedError('settingsStoreProvider is set in main'),
);
