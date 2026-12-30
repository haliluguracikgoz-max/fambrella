import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The time of the app is that of the server. On a phone whose clock is ten minutes slow a
/// safety timer would otherwise show ten minutes that are not there any more.
///
/// The whole app runs inside `withClock(time.clock, …)`, see `main`, so nobody needs to
/// know of it: `clock.now()` is right everywhere. By how much the phone is off says the
/// native side, because its reminders ring by the same clock, also without internet and
/// after a restart.
class ServerClock extends ChangeNotifier {
  ServerClock(this._core, {Clock phone = const Clock()}) : _phone = phone;

  final FbCore _core;
  final Clock _phone;
  StreamSubscription<Duration>? _ahead;
  Future<void>? _following;
  Duration _by = Duration.zero;

  late final Clock clock = Clock(() => _phone.now().add(_by));

  /// Completes once the native side has said how far the phone is off, or after a moment
  /// without an answer. Changes that come later tell the listeners.
  Future<void> follow() => _following ??= _follow();

  Future<void> _follow() async {
    final known = Completer<void>();
    void isKnown() {
      if (!known.isCompleted) known.complete();
    }

    _ahead = _core.clockAhead.listen(
      (by) {
        final isNew = by != _by;
        _by = by;
        isKnown();
        if (isNew) notifyListeners();
      },
      // Without an answer the clock of the phone counts.
      onError: (Object _) => isKnown(),
    );
    await known.future.timeout(const Duration(seconds: 1), onTimeout: () {});
  }

  @override
  void dispose() {
    unawaited(_ahead?.cancel());
    super.dispose();
  }
}

/// Follows nobody until `main` replaces it.
final serverClockProvider = Provider<ServerClock>(
  (ref) => ServerClock(ref.watch(fbCoreProvider)),
);
