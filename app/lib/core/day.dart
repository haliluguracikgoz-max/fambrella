import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/core/server_clock.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The present day at midnight. Watch it for everything that belongs to a day: it
/// changes at night, and in the morning when the phone wakes up.
final dayProvider = NotifierProvider<DayNotifier, DateTime>(DayNotifier.new);

class DayNotifier extends Notifier<DateTime> {
  Timer? _midnight;

  @override
  DateTime build() {
    final time = ref.watch(serverClockProvider)..addListener(check);
    ref
      ..onDispose(() => time.removeListener(check))
      ..onDispose(() => _midnight?.cancel());
    return _today();
  }

  /// The app is visible again; the timer may have slept with the phone.
  void check() {
    final today = _today();
    if (today != state) state = today;
  }

  DateTime _today() {
    final now = clock.now();
    _midnight?.cancel();
    _midnight = Timer(
      DateTime(now.year, now.month, now.day + 1).difference(now),
      check,
    );
    return DateTime(now.year, now.month, now.day);
  }
}

/// [count] days that end with [last], oldest first. Safe when the clocks change.
List<DateTime> daysUntil(DateTime last, {required int count}) => [
  for (var back = count - 1; back >= 0; back--)
    DateTime(last.year, last.month, last.day - back),
];
