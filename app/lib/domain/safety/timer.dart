import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

enum TimerStatus { running, due, done, cancelled, alerted }

/// Where a timer stands on the clock of this phone. The server keeps the time; this is
/// what the page may say until it hears from it.
enum TimerPhase {
  running,

  /// The time is up, and nobody has been told yet.
  due,

  /// Whoever was chosen is being told, or was.
  alerted,
  over,
}

/// "Eve yürüyorum": if "İyiyim" does not come in time, the chosen people are told.
/// `docs/api/features.md`, "Safety timer".
@immutable
class SafetyTimer {
  const SafetyTimer({
    required this.id,
    required this.memberId,
    required this.alertIds,
    required this.startedAt,
    required this.endsAt,
    required this.grace,
    required this.status,
    required this.told,
    this.note,
    this.alertedAt,
    this.finishedAt,
    this.saidOk = false,
  });

  factory SafetyTimer.fromJson(Json json) => SafetyTimer(
    id: json.str('id'),
    memberId: json.str('memberId'),
    note: json.strOrNull('note'),
    alertIds: json.strings('alertIds'),
    startedAt: json.time('startedAt'),
    endsAt: json.time('endsAt'),
    grace: Duration(seconds: json.integer('graceSec')),
    status: json.choice('status', TimerStatus.values, or: TimerStatus.running),
    alertedAt: json.timeOrNull('alertedAt'),
    told: json.list('told', CheckinTold.fromJson),
    finishedAt: json.timeOrNull('finishedAt'),
  );

  final String id;
  final String memberId;

  /// What the person is doing, in their own words.
  final String? note;

  /// Who is told, in the order of the choice.
  final List<String> alertIds;
  final DateTime startedAt;
  final DateTime endsAt;

  /// So long after [endsAt] the phone asks loudly before anybody is told.
  final Duration grace;
  final TimerStatus status;
  final DateTime? alertedAt;
  final List<CheckinTold> told;
  final DateTime? finishedAt;

  /// "İyiyim" was said here and still waits for the internet. The server does not know
  /// it, so the time goes on.
  final bool saidOk;

  bool get isOver => finishedAt != null;

  DateTime get tellsAt => endsAt.add(grace);

  TimerPhase phaseAt(DateTime now) {
    if (isOver) return TimerPhase.over;
    if (status == TimerStatus.alerted || !now.isBefore(tellsAt)) {
      return TimerPhase.alerted;
    }
    return now.isBefore(endsAt) ? TimerPhase.running : TimerPhase.due;
  }

  /// Whole minutes until the end, so that the last one says 1.
  int minutesLeft(DateTime now) =>
      (endsAt.difference(now).inMilliseconds / 60000).ceil();

  SafetyTimer withOk() => SafetyTimer(
    id: id,
    memberId: memberId,
    note: note,
    alertIds: alertIds,
    startedAt: startedAt,
    endsAt: endsAt,
    grace: grace,
    status: status,
    alertedAt: alertedAt,
    told: told,
    finishedAt: finishedAt,
    saidOk: true,
  );
}

extension Timers on List<SafetyTimer> {
  /// The one of this person that is not over. There is one at most.
  SafetyTimer? of(String memberId) =>
      firstWhereOrNull((one) => one.memberId == memberId && !one.isOver);
}
