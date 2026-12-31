import 'dart:async';
import 'dart:convert';

import 'package:clock/clock.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// A code is on its way to [email].
@immutable
class SentCode {
  const SentCode({required this.email, required this.at, this.newcomersFrom});

  static SentCode? parse(String? text) {
    if (text == null) return null;
    try {
      final json = jsonDecode(text) as Json;
      return SentCode(
        email: json.str('email'),
        at: json.time('at'),
        newcomersFrom: json.timeOrNull('newcomersFrom'),
      );
    } on Object {
      return null;
    }
  }

  final String email;
  final DateTime at;

  /// Only somebody with an account got one. Somebody new has to wait until then.
  final DateTime? newcomersFrom;

  /// How long the server accepts it.
  static const lifetime = Duration(minutes: 10);

  /// Until the next one may be asked for.
  static const pause = Duration(seconds: 60);

  bool get isOver => clock.now().isAfter(at.add(lifetime));

  /// Until a new one may be asked for. Not positive when it may.
  Duration get wait => at.add(pause).difference(clock.now());

  String encode() => jsonEncode({
    'email': email,
    'at': timeToJson(at),
    if (newcomersFrom case final from?) 'newcomersFrom': timeToJson(from),
  });
}

/// The code that was asked for last, or null. It is kept on the phone, because many
/// phones close the app while its owner looks for the code in the mail.
final sentCodeProvider = NotifierProvider<SignIn, SentCode?>(SignIn.new);

class SignIn extends Notifier<SentCode?> {
  static const _key = 'app.signIn';

  @override
  SentCode? build() {
    final saved = SentCode.parse(ref.read(settingsStoreProvider)[_key]);
    return saved == null || saved.isOver ? null : saved;
  }

  Future<void> sendCode(String email) async {
    var at = clock.now();
    DateTime? newcomersFrom;
    try {
      newcomersFrom = await ref
          .read(sessionProvider.notifier)
          .requestCode(email);
    } on ApiError catch (e) {
      final wait = e.retryAfter;
      final isUnderway =
          e.code == ApiErrorCode.rateLimited &&
          wait != null &&
          wait <= SentCode.pause;
      if (!isUnderway) rethrow;
      // Asked for a moment ago, perhaps before the app was closed.
      at = at.subtract(SentCode.pause - wait);
      if (state?.email == email) newcomersFrom = state!.newcomersFrom;
    }
    state = SentCode(email: email, at: at, newcomersFrom: newcomersFrom);
    await ref.read(settingsStoreProvider).set(_key, state!.encode());
  }

  /// Throws `code_invalid` or `code_expired`.
  Future<void> enter(String code) async {
    await ref
        .read(sessionProvider.notifier)
        .signIn(email: state!.email, code: code);
    forget();
  }

  /// Another address, or done.
  void forget() {
    state = null;
    unawaited(ref.read(settingsStoreProvider).set(_key, null));
  }
}
