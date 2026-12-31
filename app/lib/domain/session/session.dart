import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:clock/clock.dart';
import 'package:fambrella/core/api/api_client.dart';
import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/cache_store.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/config.dart';
import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/core/map/map_cache.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/services.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/domain/licence/licence.dart';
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
  const SignedOut({this.before, this.wasRemoved = false});

  /// Whose phone this still is. Only the screens want a new code: link, siren, SOS and
  /// reminders go on natively, with credentials of their own.
  final KnownPerson? before;

  /// The server has ended this phone: somebody signed it out from another one, or the
  /// account is gone.
  final bool wasRemoved;
}

final class SignedIn extends Session {
  const SignedIn({
    required this.user,
    required this.memberships,
    this.silentSosFrom,
  });

  final User user;

  /// Null as long as we could not ask the server.
  final List<Membership>? memberships;

  /// From when on this phone shows who gets a silent SOS. Null: it always has. Whoever
  /// reads somebody's mails can sign in as them, and must not find out here.
  final DateTime? silentSosFrom;
}

/// Who signed in on this phone. Remembered until they sign out here.
@immutable
class KnownPerson {
  const KnownPerson({required this.id, required this.email});

  factory KnownPerson.fromJson(Json json) =>
      KnownPerson(id: json.str('id'), email: json.str('email'));

  final String id;
  final String email;

  Json toJson() => {'id': id, 'email': email};
}

/// Signing in with a code by e-mail, renewing the access, signing out.
///
/// The app never signs anybody out by itself. Somebody who opens it after a year, in an
/// emergency, must find everything in its place.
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
  static const _personKey = 'user.known';
  static const _silentFromKey = 'user.silentSosFrom';

  SavedSession? _saved;

  ApiClient get _api => ref.read(apiProvider);
  SessionStore get _store => ref.read(sessionStoreProvider);
  SettingsStore get _settings => ref.read(settingsStoreProvider);

  @override
  Session build() {
    if (ref.watch(endedElsewhereProvider)) {
      return const SignedOut(wasRemoved: true);
    }
    final saved = _saved = ref.watch(savedSessionProvider);
    if (saved == null) return SignedOut(before: _knownPerson());
    return _signedIn(saved.user);
  }

  SignedIn _signedIn(User user) => SignedIn(
    user: user,
    memberships: _knownMemberships(),
    silentSosFrom: switch (_settings[_silentFromKey]) {
      final text? when text.isNotEmpty => DateTime.tryParse(text),
      _ => null,
    },
  );

  @override
  String? get accessToken => _saved?.accessToken;

  @override
  DateTime? get accessExpiresAt => _saved?.accessExpiresAt;

  /// Asks for a six-digit code by e-mail. A time: too many asked today, so only somebody
  /// with an account gets one now, and somebody new from then on. The server does not say
  /// which of the two this address is.
  Future<DateTime?> requestCode(String email) async {
    final answer = await _api.public(
      'POST',
      '/auth/otp',
      body: {'email': email.trim(), 'lang': ref.read(languageProvider).code},
    );
    return (answer as Json?)?.timeOrNull('newcomersFrom');
  }

  /// Throws `code_invalid` or `code_expired`. Whoever signs in has read on the welcome
  /// page that this accepts the terms.
  Future<void> signIn({required String email, required String code}) async {
    final device = await ref.read(deviceInfoProvider.future);
    final answer = await _api.public(
      'POST',
      '/auth/verify',
      body: {
        'email': email.trim(),
        'code': code,
        'terms': ConsentKind.terms.version,
        'device': {...device, 'lang': ref.read(languageProvider).code},
      },
    );
    final saved = SavedSession.fromJson(answer! as Json);
    final before = _knownPerson();
    // Somebody else takes over the phone.
    if (before != null && before.id != saved.user.id) await _end();
    await _keep(saved);
    // Until the server has said it: rather closed for a moment than open.
    final soLong = clock.now().add(const Duration(days: 7));
    await _settings.set(_silentFromKey, timeToJson(soLong));
    await configureNative();
    try {
      await reload();
    } on ApiError {
      // The opening screen tries again when the families are not known.
      state = _signedIn(saved.user);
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
    final gone = {
      for (final m in _knownMemberships() ?? <Membership>[]) m.familyId,
    }..removeAll([for (final m in memberships) m.familyId]);
    final licence = me.objectOrNull('licence', Licence.fromJson);
    if (licence != null) await ref.read(licenceProvider.notifier).take(licence);
    await _keep(saved.withUser(user));
    await _settings.set(
      _membershipsKey,
      jsonEncode(listToJson([for (final m in memberships) m.toJson()])),
    );
    final silentSosFrom = me.timeOrNull('silentSosFrom');
    await _settings.set(
      _silentFromKey,
      silentSosFrom == null ? '' : timeToJson(silentSosFrom),
    );
    if (_saved != null) {
      state = SignedIn(
        user: user,
        memberships: memberships,
        silentSosFrom: silentSosFrom,
      );
    }
    if (gone.isNotEmpty) await _forgetFamilies(gone);
  }

  /// Somebody is no longer in these families, so nothing of them stays on this phone:
  /// no conversation, no place, no picture, and nothing that was still to be sent there.
  /// Only an answer to an SOS still goes, because whoever got one keeps it until it is
  /// over. What was saved of another family goes along and comes again from the server.
  Future<void> _forgetFamilies(Set<String> ids) async {
    final outbox = ref.read(outboxProvider);
    for (final item in outbox.items) {
      final isTheirs = ids.any((id) => item.path.startsWith('/families/$id/'));
      if (isTheirs && !item.path.contains('/sos/')) {
        await quietly(() => outbox.discard(item.id));
      }
    }
    await quietly(ref.read(cacheStoreProvider).clear);
    await quietly(ref.read(mediaProvider).clear);
    unawaited(forgetMaps());
  }

  /// `displayName`, `phone`, `lang`, `timezone`.
  Future<void> updateMe(Json changes) async {
    await _api.patch('/me', changes);
    await reload();
  }

  /// [jpeg] is what the person has cut out, see `changeMyPhoto`.
  Future<void> setPhoto(Uint8List jpeg) async {
    final folder = await Directory.systemTemp.createTemp('photo');
    try {
      final file = await File('${folder.path}/me.jpg').writeAsBytes(jpeg);
      await _api.upload('/me/photo', file, method: 'PUT');
    } finally {
      await quietly(() => folder.delete(recursive: true));
    }
    await reload();
  }

  Future<void> removePhoto() async {
    await _api.delete('/me/photo');
    await reload();
  }

  /// Says yes or no to one of our questions. A no to health data also deletes what was
  /// stored.
  Future<void> answerConsent(ConsentKind kind, {required bool given}) async {
    await _api.put('/me/consents/${kind.wire}', {
      'version': kind.version,
      'given': given,
    });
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
    bool isStillOurs() => _saved?.refreshToken == saved.refreshToken;
    try {
      final answer = await _api.public(
        'POST',
        '/auth/refresh',
        body: {'refreshToken': saved.refreshToken},
      );
      // Signed out, or in again, while we were asking.
      if (!isStillOurs()) return _saved?.accessToken;
      final renewed = _saved!.renewed(answer! as Json);
      _saved = renewed;
      await quietly(() => _store.write(renewed));
      return renewed.accessToken;
    } on ApiError catch (e) {
      // Only our own server can end this, by saying so. Every other answer says nothing
      // about the sign-in: its restart, a hotel Wi-Fi, a certificate that is not ours.
      if (e.status != 401) throw e.isOffline ? e : const ApiError.offline();
      if (!isStillOurs()) return _saved?.accessToken;
      if (_isLeaving) {
        _isRefused = true;
      } else {
        await _askAgain();
      }
      return null;
    }
  }

  /// When the server has ended this phone itself, the native side has already cleared
  /// itself, perhaps long ago with the app closed. Then nothing stays here either.
  Future<void> forgetIfEndedElsewhere() async {
    if (_isLeaving) return;
    if (await isEndedElsewhere(ref.read(fbCoreProvider)) && !_isLeaving) {
      await _forget(wasRemoved: true);
    }
  }

  /// The person signs out on this phone.
  Future<void> signOut() => leave(() async {
    if (_saved case final saved?) {
      try {
        await _api
            .post('/auth/logout', {'refreshToken': saved.refreshToken})
            .timeout(const Duration(seconds: 6));
      } on Object {
        // Without internet the phone forgets everything all the same.
      }
    }
    return true;
  });

  /// True while the person signs out or deletes the account here. The server refuses this
  /// phone from that moment on, often before its answer is here, and must not be taken for
  /// one that wants a new code or for a sign-out from another device.
  bool _isLeaving = false;

  /// The server wanted a new code meanwhile.
  bool _isRefused = false;

  /// [tell] says to the server that the person leaves, and answers whether they are gone
  /// from there now. Only then this phone forgets them.
  Future<bool> leave(Future<bool> Function() tell) async {
    var isGone = false;
    _isLeaving = true;
    _isRefused = false;
    try {
      isGone = await tell();
      if (isGone) await _end();
      return isGone;
    } finally {
      _isLeaving = false;
      // They are still here. What was passed over meanwhile was meant after all.
      if (!isGone) await (_isRefused ? _askAgain() : forgetIfEndedElsewhere());
    }
  }

  /// Stops the native side and forgets everything about the person. Only for somebody who
  /// signs out here, deletes the account here or takes over the phone.
  Future<void> _end() async {
    if (_saved == null && _knownPerson() == null) return;
    // First, so that no position is sent any more whatever happens next.
    await quietly(ref.read(fbCoreProvider).clear);
    // The map may take its time, nobody waits for it.
    unawaited(forgetMaps());
    await _forget();
  }

  /// The server wants a new code from the person. Only the screens end: nothing is
  /// forgotten, and what protects the person goes on natively.
  Future<void> _askAgain() async {
    _saved = null;
    state = SignedOut(before: _knownPerson());
    await quietly(_store.clear);
    await forgetIfEndedElsewhere();
  }

  Future<void> _forget({bool wasRemoved = false}) async {
    _saved = null;
    state = SignedOut(wasRemoved: wasRemoved);
    await quietly(_store.clear);
    await _settings.forgetPersonal();
    await clearPersonalData(ref);
  }

  Future<void> _keep(SavedSession saved) async {
    _saved = saved;
    // Should the keystore of the phone be broken, the person is signed in until the next
    // start at least, and then asked for a new code.
    await quietly(() => _store.write(saved));
    final person = KnownPerson(id: saved.user.id, email: saved.user.email);
    await _settings.set(_personKey, jsonEncode(person.toJson()));
  }

  KnownPerson? _knownPerson() {
    final text = _settings[_personKey];
    if (text == null) return null;
    try {
      return KnownPerson.fromJson(jsonDecode(text) as Json);
    } on Object {
      return null;
    }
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
