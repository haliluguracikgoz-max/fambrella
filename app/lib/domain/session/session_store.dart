import 'dart:convert';

import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/domain/session/user.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// What proves who this phone belongs to. Kept encrypted, never logged.
@immutable
class SavedSession {
  const SavedSession({
    required this.user,
    required this.accessToken,
    required this.accessExpiresAt,
    required this.refreshToken,
    required this.deviceId,
    required this.deviceToken,
  });

  /// The answer to `POST /auth/verify`, and what we stored ourselves.
  factory SavedSession.fromJson(Json json) => SavedSession(
    user: json.object('user', User.fromJson),
    accessToken: json.str('accessToken'),
    accessExpiresAt: json.time('accessExpiresAt'),
    refreshToken: json.str('refreshToken'),
    deviceId: json.str('deviceId'),
    deviceToken: json.str('deviceToken'),
  );

  final User user;
  final String accessToken;
  final DateTime accessExpiresAt;
  final String refreshToken;
  final String deviceId;
  final String deviceToken;

  /// After `POST /auth/refresh`.
  SavedSession renewed(Json json) => SavedSession(
    user: user,
    accessToken: json.str('accessToken'),
    accessExpiresAt: json.time('accessExpiresAt'),
    refreshToken: json.str('refreshToken'),
    deviceId: deviceId,
    deviceToken: deviceToken,
  );

  SavedSession withUser(User user) => SavedSession(
    user: user,
    accessToken: accessToken,
    accessExpiresAt: accessExpiresAt,
    refreshToken: refreshToken,
    deviceId: deviceId,
    deviceToken: deviceToken,
  );

  Json toJson() => {
    'user': user.toJson(),
    'accessToken': accessToken,
    'accessExpiresAt': timeToJson(accessExpiresAt),
    'refreshToken': refreshToken,
    'deviceId': deviceId,
    'deviceToken': deviceToken,
  };

  @override
  String toString() => 'SavedSession';
}

abstract interface class SessionStore {
  Future<SavedSession?> read();
  Future<void> write(SavedSession session);
  Future<void> clear();
}

class SecureSessionStore implements SessionStore {
  const SecureSessionStore([this._storage = const FlutterSecureStorage()]);

  final FlutterSecureStorage _storage;

  static const _key = 'session';

  /// The keystore of some phones fails for a moment, for example right after a restart.
  /// Left alone, the storage then deletes everything, and the person would be signed out
  /// by their own phone.
  static const _keep = AndroidOptions(resetOnError: false);

  @override
  Future<SavedSession?> read() async {
    for (final wait in const [0, 300, 900]) {
      await Future<void>.delayed(Duration(milliseconds: wait));
      try {
        final text = await _storage.read(key: _key, aOptions: _keep);
        if (text == null) return null;
        return SavedSession.fromJson(jsonDecode(text) as Json);
      } on PlatformException {
        continue;
      } on Object {
        // Written by a version we do not know any more.
        return null;
      }
    }
    // Nothing is deleted: the next start may be able to read it.
    return null;
  }

  @override
  Future<void> write(SavedSession session) async {
    final text = jsonEncode(session.toJson());
    try {
      await _storage.write(key: _key, value: text, aOptions: _keep);
    } on PlatformException {
      // The key is gone for good. What it protected is worth nothing any more.
      await _storage.write(key: _key, value: text);
    }
  }

  @override
  Future<void> clear() => _storage.delete(key: _key);
}

class MemorySessionStore implements SessionStore {
  MemorySessionStore([this.saved]);

  SavedSession? saved;

  @override
  Future<SavedSession?> read() async => saved;

  @override
  Future<void> write(SavedSession session) async => saved = session;

  @override
  Future<void> clear() async => saved = null;
}

final sessionStoreProvider = Provider<SessionStore>(
  (ref) => const SecureSessionStore(),
);

/// Read once before the first frame, see `prepareApp`.
final savedSessionProvider = Provider<SavedSession?>((ref) => null);

/// Whether the server ended this phone while the app was closed. Read before the first
/// frame as well: whoever holds a lost phone must not see the family for a moment.
final endedElsewhereProvider = Provider<bool>((ref) => false);

Future<bool> isEndedElsewhere(FbCore core) async {
  try {
    return await core.signedOutElsewhere().timeout(const Duration(seconds: 2));
  } on Exception {
    return false;
  }
}
