import 'package:fambrella/modules/modules.dart';

import 'fake_server.dart';
import 'family.dart';

/// A timer as the server sends it: Ayşe walks home and started it [started] ago for
/// [minutes]. [alerted] and [finished] are also "ago". The state that belongs to the time
/// unless given.
Json timerJson({
  String id = 'timer',
  String of = 'ayse',
  String? note = 'Eve yürüyorum',
  List<String> tells = const ['mehmet', 'nermin'],
  Duration started = const Duration(minutes: 6),
  int minutes = 30,
  String? status,
  Duration? alerted,
  List<Json> told = const [],
  Duration? finished,
}) {
  final left = Duration(minutes: minutes) - started;
  return {
    'id': id,
    'memberId': of,
    'note': note,
    'alertIds': tells,
    'startedAt': ago(started),
    'endsAt': ago(-left),
    'graceSec': 120,
    'status':
        status ??
        (alerted != null
            ? 'alerted'
            : (left > Duration.zero ? 'running' : 'due')),
    'alertedAt': alerted == null ? null : ago(alerted),
    'told': told,
    'finishedAt': finished == null ? null : ago(finished),
  };
}

extension FakeTimers on FakeServer {
  /// What is not over: in the list and one by one. The others only one by one.
  void timers(List<Json> timers) {
    answer(
      'GET $familyPath/timers',
      listToJson([
        for (final one in timers)
          if (one['finishedAt'] == null) one,
      ]),
    );
    for (final one in timers) {
      answer('GET $familyPath/timers/${one['id']}', one);
    }
  }
}
