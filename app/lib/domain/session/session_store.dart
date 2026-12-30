import 'dart:convert';

import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/domain/session/user.dart';
import 'package:flutter/foundation.dart';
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

  @override
  Future<SavedSession?> read() async {
    try {
      final text = await _storage.read(key: _key);
      if (text == null) return null;
      return SavedSession.fromJson(jsonDecode(text) as Json);
    } on Object {
      // The key of this phone changed or the format is old: sign in again.
      await clear();
      return null;
    }
  }

  @override
  Future<void> write(SavedSession session) =>
      _storage.write(key: _key, value: jsonEncode(session.toJson()));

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

/// Read once before the first frame, see `main`.
final savedSessionProvider = Provider<SavedSession?>((ref) => null);
