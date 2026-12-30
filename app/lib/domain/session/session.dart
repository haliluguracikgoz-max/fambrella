import 'dart:async';
import 'dart:convert';

import 'package:fambrella/core/api/api_client.dart';
import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/config.dart';
import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/services.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/domain/session/device_info.dart';
import 'package:fambrella/domain/session/session_store.dart';
import 'package:fambrella/domain/session/user.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

export 'package:fambrella/domain/session/user.dart';

/// Who uses this phone.
@immutable
sealed class Session {
  const Session();
}

final class SignedOut extends Session {
  const SignedOut({this.wasRemoved = false});

  /// Not the person but an admin or another phone ended it: say so.
  final bool wasRemoved;
}

final class SignedIn extends Session {
  const SignedIn({required this.user, required this.memberships});

  final User user;

  /// Null as long as we could not ask the server.
  final List<Membership>? memberships;
}

/// Signing in with a code by e-mail, renewing the access, signing out.
final sessionProvider = NotifierProvider<SessionController, Session>(
  SessionController.new,
);

/// The signed-in person, or null.
final userProvider = Provider<User?>(
  (ref) => switch (ref.watch(sessionProvider)) {
    SignedIn(:final user) => user,
    SignedOut() => null,
  },
);

class SessionController extends Notifier<Session> implements TokenSource {
  static const _membershipsKey = 'user.memberships';

  SavedSession? _saved;

  ApiClient get _api => ref.read(apiProvider);
  SessionStore get _store => ref.read(sessionStoreProvider);
  SettingsStore get _settings => ref.read(settingsStoreProvider);

  @override
  Session build() {
    final saved = _saved = ref.watch(savedSessionProvider);
    if (saved == null) return const SignedOut();
    return SignedIn(user: saved.user, memberships: _knownMemberships());
  }

  @override
  String? get accessToken => _saved?.accessToken;

  @override
  DateTime? get accessExpiresAt => _saved?.accessExpiresAt;

  /// Asks for a six-digit code by e-mail.
  Future<void> requestCode(String email) => _api.public(
    'POST',
    '/auth/otp',
    body: {'email': email.trim(), 'lang': ref.read(languageProvider).code},
  );

  /// Throws `code_invalid` or `code_expired`.
  Future<void> signIn({required String email, required String code}) async {
    final device = await ref.read(deviceInfoProvider.future);
    final answer = await _api.public(
      'POST',
      '/auth/verify',
      body: {
        'email': email.trim(),
        'code': code,
        'device': {...device, 'lang': ref.read(languageProvider).code},
      },
    );
    final saved = SavedSession.fromJson(answer! as Json);
    _saved = saved;
    await _store.write(saved);
    await configureNative();
    try {
      await reload();
    } on ApiError {
      // The opening screen tries again.
      state = SignedIn(user: saved.user, memberships: null);
    }
  }

  /// Fetches the person and the families again, for example after joining one.
  Future<void> reload() async {
    final answer = await _api.get('/me');
    final saved = _saved;
    if (saved == null) return;
    final me = answer! as Json;
    final user = me.object('user', User.fromJson);
    final memberships = me.list('memberships', Membership.fromJson);
    _saved = saved.withUser(user);
    await _store.write(_saved!);
    await _settings.set(
      _membershipsKey,
      jsonEncode(listToJson([for (final m in memberships) m.toJson()])),
    );
    if (_saved != null) {
      state = SignedIn(user: user, memberships: memberships);
    }
  }

  /// `displayName`, `phone`, `lang`, `timezone`.
  Future<void> updateMe(Json changes) async {
    await _api.patch('/me', changes);
    await reload();
  }

  /// Hands the credentials to the native side, at every start.
  Future<void> configureNative() async {
    final saved = _saved;
    if (saved == null) return;
    final base = ref.read(appConfigProvider).apiBase;
    final session = DeviceSession(
      apiBase: base.toString(),
      deviceId: saved.deviceId,
      deviceToken: saved.deviceToken,
      lang: ref.read(languageProvider).code,
    );
    await quietly(() => ref.read(fbCoreProvider).configure(session));
  }

  @override
  Future<String?> refresh() async {
    final saved = _saved;
    if (saved == null) return null;
    try {
      final answer = await _api.public(
        'POST',
        '/auth/refresh',
        body: {'refreshToken': saved.refreshToken},
      );
      // Signed out while we were asking.
      if (_saved == null) return null;
      final renewed = _saved!.renewed(answer! as Json);
      _saved = renewed;
      await _store.write(renewed);
      return renewed.accessToken;
    } on ApiError catch (e) {
      if (e.isTemporary) rethrow;
      await end(wasRemoved: true);
      return null;
    }
  }

  /// The person signs out on this phone.
  Future<void> signOut() async {
    final saved = _saved;
    if (saved == null) return;
    try {
      await _api
          .post('/auth/logout', {'refreshToken': saved.refreshToken})
          .timeout(const Duration(seconds: 6));
    } on Object {
      // Without internet the phone forgets everything all the same.
    }
    await end();
  }

  /// Forgets everything about the person on this phone.
  Future<void> end({bool wasRemoved = false}) async {
    if (_saved == null) return;
    _saved = null;
    state = SignedOut(wasRemoved: wasRemoved);
    await _store.clear();
    await _settings.forgetPersonal();
    await clearPersonalData(ref);
    await quietly(ref.read(fbCoreProvider).clear);
  }

  List<Membership>? _knownMemberships() {
    final text = _settings[_membershipsKey];
    if (text == null) return null;
    try {
      return readList(jsonDecode(text), Membership.fromJson);
    } on Object {
      return null;
    }
  }
}

/// Lets the shared API client use the session without either knowing the other.
class SessionTokens implements TokenSource {
  const SessionTokens(this._ref);

  final Ref _ref;

  SessionController get _session => _ref.read(sessionProvider.notifier);

  @override
  String? get accessToken => _session.accessToken;

  @override
  DateTime? get accessExpiresAt => _session.accessExpiresAt;

  @override
  Future<String?> refresh() => _session.refresh();
}
