import 'dart:async';

import 'package:fambrella/modules/modules.dart';

/// An SOS that begins or ends changes what one may know of the timer of somebody else.
const _refreshOn = {'timer.changed', 'sos.changed'};

/// Mine that is not over, and those of others of which I was told.
final timersProvider = cachedRead<List<SafetyTimer>>(
  request: (ref) => ReadRequest(
    '${ref.watch(familyPathProvider)}/timers',
    query: const {'status': 'active'},
  ),
  decode: (json) => readList(json, SafetyTimer.fromJson),
  refreshOn: _refreshOn,
  unsent: Unsent(
    timersQueue,
    (timers, item) => [for (final one in timers) timerWithOk(one, item)],
  ),
);

/// One timer, for its page.
final timerProvider = cachedReadBy<SafetyTimer, String>(
  request: (ref, id) =>
      ReadRequest('${ref.watch(familyPathProvider)}/timers/$id'),
  decode: (json) => SafetyTimer.fromJson(json! as Json),
  refreshOn: _refreshOn,
  unsent: (_) => const Unsent(timersQueue, timerWithOk),
);

/// One timer that does not belong to the family on screen.
final personalTimerProvider = cachedReadBy<PersonalTimer, String>(
  request: (_, id) => ReadRequest('/me/timers/$id'),
  decode: (json) => PersonalTimer.fromJson(json! as Json),
  refreshOn: const {..._refreshOn, 'location.updated'},
  // Where somebody else is does not matter here.
  patch: (timer, event) =>
      event.type == 'location.updated' &&
          event.data.strOrNull('memberId') != timer.timer.memberId
      ? timer
      : null,
  unsent: (_) => const Unsent(timersQueue, timerPersonWithOk),
);

final timerActionsProvider = Provider(TimerActions.new);

/// Starting and more time happen now or visibly not. "İyiyim" may wait for the internet.
class TimerActions {
  TimerActions(this._ref);

  final Ref _ref;

  /// By person: "İyiyim" may still wait on this phone when somebody else has taken them
  /// out of the family, and is needed then as much as before.
  static String _pathOf(SafetyTimer timer) => '/me/timers/${timer.id}';

  /// It runs only once the server has it. Trying again with the same [requestId] never
  /// starts a second one.
  Future<SafetyTimer> start({
    required String requestId,
    required int minutes,
    required List<String> alertIds,
    String? note,
  }) async {
    try {
      final answer = await _ref
          .read(apiProvider)
          .sendNow(
            'POST',
            '${_ref.read(familyPathProvider)}/timers',
            body: {
              'id': requestId,
              'minutes': minutes,
              'note': note,
              'alertIds': alertIds,
            },
          );
      return SafetyTimer.fromJson(answer! as Json);
    } finally {
      // Also when it failed: it may have arrived, or one runs that was started elsewhere.
      _reload(requestId);
    }
  }

  /// On top of what is left, or from now on when the time is up. Pressed twice for the
  /// same end it counts once.
  Future<void> extend(SafetyTimer timer, {required int minutes}) async {
    try {
      await _ref
          .read(apiProvider)
          .sendNow(
            'POST',
            '${_pathOf(timer)}/extend',
            body: {'minutes': minutes, 'endsAt': timeToJson(timer.endsAt)},
          );
    } finally {
      _reload(timer.id);
    }
  }

  /// "İyiyim". True once the server has it, false while it waits: until then the time goes
  /// on and somebody may be told. Throws the [ApiError] when the server refuses it.
  Future<bool> done(SafetyTimer timer) async {
    final outbox = _ref.read(outboxProvider);
    final id = 'done-${timer.id}';
    // Pressed again it is sent again, whatever became of the one before.
    await outbox.discard(id);
    final arrived = Completer<bool>();
    final results = outbox.results.listen((result) {
      if (result.item.id != id || arrived.isCompleted) return;
      switch (result.error) {
        case final error? when !error.isGone:
          arrived.completeError(error);
        case _:
          arrived.complete(true);
          // Gone means that it is over already, for example from the watch.
          if (result.error != null) unawaited(outbox.discard(id));
      }
    });
    arrived.future.ignore();
    try {
      await outbox.add(
        queue: timersQueue,
        method: 'POST',
        path: '${_pathOf(timer)}/done',
        id: id,
      );
      // The phone itself reminds as well, also without internet.
      unawaited(
        quietly(
          () => _ref.read(fbCoreProvider).reminderDone('timer:${timer.id}'),
        ),
      );
      if (_ref.read(networkProvider).valueOrNull == false) return false;
      final hasIt = await arrived.future.timeout(
        const Duration(milliseconds: 1500),
        onTimeout: () => false,
      );
      if (hasIt) _reload(timer.id);
      return hasIt;
    } finally {
      unawaited(results.cancel());
    }
  }

  void _reload(String id) {
    if (_ref.exists(timersProvider)) {
      unawaited(_ref.read(timersProvider.notifier).refresh());
    }
    if (_ref.exists(timerProvider(id))) {
      unawaited(_ref.read(timerProvider(id).notifier).refresh());
    }
    if (_ref.exists(personalTimersProvider)) {
      unawaited(_ref.read(personalTimersProvider.notifier).refresh());
    }
    if (_ref.exists(personalTimerProvider(id))) {
      unawaited(_ref.read(personalTimerProvider(id).notifier).refresh());
    }
  }
}
