import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// What became of the siren on the phone of one person.
enum SirenState {
  sent,
  delivered,
  ringing,
  answered,

  /// The phone has it but makes no sound.
  failed,

  /// The phone did not get it. It still rings when it comes back within ten minutes.
  unreachable,

  /// This person does not let us sound a siren.
  notAllowed,

  /// Too many within one hour.
  limited,
}

@immutable
class SirenTarget {
  const SirenTarget({
    required this.memberId,
    required this.state,
    required this.at,
  });

  factory SirenTarget.fromJson(Json json) => SirenTarget(
    memberId: json.str('memberId'),
    state: json.choice('state', SirenState.values, or: SirenState.sent),
    at: json.time('at'),
  );

  final String memberId;
  final SirenState state;

  /// Since when it is so.
  final DateTime at;
}

/// One siren, as in `docs/api/features.md` "Siren".
@immutable
class Siren {
  const Siren({
    required this.id,
    required this.fromId,
    required this.at,
    required this.targets,
    this.message,
    this.stoppedAt,
  });

  factory Siren.fromJson(Json json) => Siren(
    id: json.str('id'),
    fromId: json.str('fromId'),
    message: json.strOrNull('message'),
    at: json.time('at'),
    stoppedAt: json.timeOrNull('stoppedAt'),
    targets: json.list('targets', SirenTarget.fromJson),
  );

  final String id;
  final String fromId;
  final String? message;
  final DateTime at;
  final DateTime? stoppedAt;

  /// Everybody it was for, when we have sounded it ourselves.
  final List<SirenTarget> targets;

  /// It rings for a minute, and again after two and after four.
  static const _ring = Duration(minutes: 1);
  static const _everyRound = Duration(minutes: 2);
  static const _rounds = 3;

  /// The last round is over.
  static final lasts = _everyRound * (_rounds - 1) + _ring;

  /// The phone of [target] makes a sound at this moment. One that could not be reached
  /// may also start later, on its own.
  bool isRinging(SirenTarget target, DateTime now) {
    if (stoppedAt != null || target.state != SirenState.ringing) return false;
    if (now.difference(target.at) < _ring) return true;
    final passed = now.difference(at);
    return passed < lasts &&
        Duration(
              microseconds: passed.inMicroseconds % _everyRound.inMicroseconds,
            ) <
            _ring;
  }

  /// It rings there, or may do so in a moment.
  bool isOpen(SirenTarget target, DateTime now) =>
      stoppedAt == null &&
      switch (target.state) {
        SirenState.sent || SirenState.delivered => now.difference(at) < lasts,
        SirenState.ringing =>
          now.difference(at) < lasts || isRinging(target, now),
        _ => false,
      };

  bool isRunning(DateTime now) => targets.any((target) => isOpen(target, now));

  /// The same as if it had begun at [start]. The clock of the phone may differ from the
  /// one of the server.
  Siren begunAt(DateTime start) {
    final shift = start.difference(at);
    return Siren(
      id: id,
      fromId: fromId,
      message: message,
      at: start,
      stoppedAt: stoppedAt?.add(shift),
      targets: [
        for (final target in targets)
          SirenTarget(
            memberId: target.memberId,
            state: target.state,
            at: target.at.add(shift),
          ),
      ],
    );
  }

  Siren stopped(DateTime at) => Siren(
    id: id,
    fromId: fromId,
    message: message,
    at: this.at,
    stoppedAt: at,
    targets: targets,
  );
}

/// The sirens of the last day that concern this person, the newest first, and the people
/// who do not want one from them.
@immutable
class SirenList {
  const SirenList({required this.items, required this.refusedBy});

  factory SirenList.fromJson(Object? json) => SirenList(
    items: readList(json, Siren.fromJson),
    refusedBy: (json! as Json).strings('refusedBy').toSet(),
  );

  final List<Siren> items;
  final Set<String> refusedBy;

  SirenList stopped(String id, DateTime at) => SirenList(
    items: [for (final one in items) one.id == id ? one.stopped(at) : one],
    refusedBy: refusedBy,
  );
}
