import 'package:collection/collection.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/domain/checkins/checkin.dart';
import 'package:fambrella/domain/family/family.dart';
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

/// A timer by person and not by family. Whoever was taken out of the family keeps theirs,
/// and nobody there is known to this phone any more, so it says itself who is who.
@immutable
class PersonalTimer {
  const PersonalTimer({
    required this.timer,
    required this.around,
    this.point,
    this.place,
  });

  factory PersonalTimer.fromJson(Json json) {
    final first = [
      for (final one in json.list('people', (one) => one))
        if (one.flag('first')) one.str('memberId'),
    ];
    Member member(String id, Json person) => Member(
      id: id,
      name: person.str('name'),
      role: Role.adult,
      colorIndex: person.integer('colorIndex'),
      photoUrl: person.strOrNull('photoUrl'),
      phone: person.strOrNull('phone'),
      alarmContactIds: id == json.str('memberId') ? first : const [],
    );
    return PersonalTimer(
      timer: SafetyTimer.fromJson(json),
      around: FamilyState(
        id: '',
        name: '',
        myId: json.str('me'),
        members: [
          json.object('person', (one) => member(json.str('memberId'), one)),
          ...json.list('people', (one) => member(one.str('memberId'), one)),
        ],
      ),
      point: json.objectOrNull('point', LocPoint.fromJson),
      place: json.strOrNull('place'),
    );
  }

  final SafetyTimer timer;

  /// Only the people of this timer: whose it is, and who hears of it.
  final FamilyState around;

  /// Where the person is, for whoever was chosen and alerted.
  final LocPoint? point;
  final String? place;

  bool get isMine => timer.memberId == around.myId;

  PersonalTimer withTimer(SafetyTimer timer) =>
      PersonalTimer(timer: timer, around: around, point: point, place: place);
}

extension Timers on List<SafetyTimer> {
  /// The one of this person that is not over. There is one at most.
  SafetyTimer? of(String memberId) =>
      firstWhereOrNull((one) => one.memberId == memberId && !one.isOver);
}
