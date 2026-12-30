import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/services.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:fambrella/domain/meds/med.dart'
    show daysBetween, timeFromJson, timeOfDayToJson;
import 'package:flutter/material.dart' show TimeOfDay;
import 'package:flutter/widgets.dart' show immutable;
import 'package:flutter_riverpod/flutter_riverpod.dart' show WidgetRef;

/// How hard an impact has to be before the phone asks.
enum CrashSensitivity { low, normal, high }

/// Whether somebody is asked how they are when nothing is seen of them by day.
@immutable
class Inactivity {
  const Inactivity({
    required this.isOn,
    required this.hours,
    required this.from,
    required this.to,
    this.pausedUntil,
  });

  factory Inactivity.fromJson(Json json) => Inactivity(
    isOn: json.flag('enabled'),
    hours: json.integer('hours'),
    from: timeFromJson(json.str('from')),
    to: timeFromJson(json.str('to')),
    pausedUntil: json.dayOrNull('pausedUntil'),
  );

  final bool isOn;

  /// So long without a sign, within one day and between [from] and [to].
  final int hours;
  final TimeOfDay from;
  final TimeOfDay to;

  /// The day on which it starts again by itself.
  final DateTime? pausedUntil;

  bool isPausedOn(DateTime day) {
    final until = pausedUntil;
    return isOn && until != null && daysBetween(day, until) > 0;
  }

  bool worksOn(DateTime day) => isOn && !isPausedOn(day);

  /// Whether so many hours pass between [from] and [to] at all.
  bool get fits => _minutes(to) - _minutes(from) >= hours * 60;

  /// When the first question of a day can come. Only when it [fits].
  TimeOfDay get firstQuestion =>
      TimeOfDay(hour: from.hour + hours, minute: from.minute);

  static int _minutes(TimeOfDay time) => time.hour * 60 + time.minute;

  /// From now on, also when it was switched off until a day.
  Inactivity watching({int? hours, TimeOfDay? from, TimeOfDay? to}) =>
      Inactivity(
        isOn: true,
        hours: hours ?? this.hours,
        from: from ?? this.from,
        to: to ?? this.to,
      );

  /// Off until [day], or until somebody switches it on again.
  Inactivity pausing({DateTime? until}) => Inactivity(
    isOn: until != null,
    hours: hours,
    from: from,
    to: to,
    pausedUntil: until,
  );

  Json toJson() => {
    'enabled': isOn,
    'hours': hours,
    'from': timeOfDayToJson(from),
    'to': timeOfDayToJson(to),
    'pausedUntil': switch (pausedUntil) {
      final day? => dayToJson(day),
      null => null,
    },
  };
}

/// What happens by itself when something may be wrong with a person.
@immutable
class SafetySettings {
  const SafetySettings(this.json);

  /// As the server has it. What this app does not know goes back unchanged.
  final Json json;

  Inactivity get inactivity => json.object('inactivity', Inactivity.fromJson);

  /// Minutes after the first question until the close contacts hear of it, and the whole
  /// family.
  int get closeAfter => json.object('escalation', (e) => e.integer('closeMin'));
  int get familyAfter =>
      json.object('escalation', (e) => e.integer('familyMin'));

  /// The close contacts hear of it when the battery is down to so many percent.
  int get batteryPercent =>
      json.object('battery', (battery) => battery.integer('alertPct'));

  /// Also at night, and also while [inactivity] is off.
  bool get tellsUnreachable =>
      json.object('unreachable', (phone) => phone.flag('tellClose'));

  bool get asksAfterCrash =>
      json.object('crash', (crash) => crash.flag('enabled'));

  CrashSensitivity get crashSensitivity => json.object(
    'crash',
    (crash) => crash.choice(
      'sensitivity',
      CrashSensitivity.values,
      or: CrashSensitivity.normal,
    ),
  );

  SafetySettings withInactivity(Inactivity inactivity) =>
      _with('inactivity', inactivity.toJson());

  SafetySettings withBattery(int percent) =>
      _with('battery', {'alertPct': percent});

  SafetySettings withUnreachable({required bool tells}) =>
      _with('unreachable', {'tellClose': tells});

  SafetySettings withCrash({
    required bool asks,
    required CrashSensitivity sensitivity,
  }) => _with('crash', {'enabled': asks, 'sensitivity': sensitivity.wire});

  /// Who may sound a siren on this phone, by its name on the wire.
  SafetySettings withSiren(String allowed) =>
      _with('siren', {'allow': allowed});

  SafetySettings _with(String part, Json value) => SafetySettings({
    ...json,
    part: {...json.object(part, (before) => before), ...value},
  });
}

/// Who hears first when something is wrong with [member]. The server decides the same way
/// when nobody was chosen: the owner, and for the owner the first adult or, where there is
/// none, the first elder, of those whose app is not off. Whom somebody has chosen stays, also when nothing reaches them.
List<Member> firstToHear(FamilyState family, Member member) {
  final others = [
    for (final other in family.active)
      if (other.id != member.id) other,
  ];
  final chosen = [
    for (final id in member.closeContactIds)
      ...others.where((other) => other.id == id),
  ];
  if (chosen.isNotEmpty) return chosen;
  Member? firstOf(Iterable<Member> some) =>
      some.where((other) => other.role == Role.owner).firstOrNull ??
      some.where((other) => other.role.isAdult).firstOrNull ??
      some.where((other) => other.role == Role.elder).firstOrNull;
  final first =
      firstOf(others.where((other) => !other.hearsNothing)) ?? firstOf(others);
  return [?first];
}

/// The settings of one member. Only the person and an admin may read them:
/// `family.canSee(member, Private.safety)`.
final safetyProvider = cachedReadBy<SafetySettings, String>(
  request: (ref, memberId) =>
      ReadRequest(_path(ref.watch(familyPathProvider), memberId)),
  decode: (json) => SafetySettings(json! as Json),
  refreshOn: const {'safety.changed'},
);

/// Changes them now or not at all. Shown at once, and taken back when it does not arrive.
Future<void> changeSafety(WidgetRef ref, String memberId, SafetySettings next) {
  final api = ref.read(apiProvider);
  final path = _path(ref.read(familyPathProvider), memberId);
  return ref
      .read(safetyProvider(memberId).notifier)
      .change((_) => next, () => api.sendNow('PUT', path, body: next.json));
}

String _path(String familyPath, String memberId) =>
    '$familyPath/members/$memberId/safety';
