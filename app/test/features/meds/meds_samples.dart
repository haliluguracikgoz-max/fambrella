import 'package:fambrella/domain/meds/meds.dart';
import 'package:flutter/material.dart' show TimeOfDay;

import '../../support/app.dart';

/// A medicine as the server tells it. Days count from today: `until: 4` is 3 January.
Json medJson(
  String id, {
  String of = 'ayse',
  String? name,
  String dose = '1 tablet',
  List<String> times = const ['09:30'],
  Json days = const {'kind': 'daily'},
  int since = -20,
  int? until,
  String? note,
  double? left,
  double perDose = 1,
  double box = 30,
  bool waiting = false,
}) => {
  'id': id,
  'memberId': of,
  'name': name ?? id,
  'dose': dose,
  'times': times,
  'days': days,
  'startDate': dayFromToday(since),
  'endDate': until == null ? null : dayFromToday(until),
  'note': note,
  'stock': left == null
      ? null
      : {'left': left, 'perDose': perDose, 'warnDays': 5, 'box': box},
  'active': true,
  'waiting': waiting,
};

String dayFromToday(int days) => dayToJson(_day(days));

/// What Ayşe takes, and her parents.
Json antibiotic({double left = 10}) => medJson(
  'antibiotic',
  name: 'Antibiyotik',
  dose: '1 kapsül',
  note: 'tok karnına',
  times: ['09:30', '21:30'],
  since: -5,
  until: 4,
  left: left,
  box: 20,
);

Json thyroid() => medJson(
  'thyroid',
  name: 'Tiroit ilacı',
  note: 'aç karnına',
  times: ['07:00'],
);

Json magnesium() =>
    medJson('magnesium', name: 'Magnezyum', times: ['22:00'], left: 12);

Json bloodPressure({double left = 8}) => medJson(
  'pressure',
  of: 'nermin',
  name: 'Tansiyon ilacı',
  times: ['09:00', '21:00'],
  left: left,
);

Json calcium() => medJson(
  'calcium',
  of: 'nermin',
  name: 'Kalsiyum',
  times: ['13:00'],
  left: 18,
);

Json heartPill() =>
    medJson('heart', of: 'kemal', name: 'Kalp ilacı', times: ['08:00']);

/// The part of the server that keeps medicines. It does what it is asked, so that a test
/// can go on from there.
///
/// Doses went well, apart from what stands in [went]:
/// `{'pressure': {'0 09:00': 'missed', '-1 21:00': 'late'}}`. What is 'fallen' came too
/// soon after a journey.
class MedsServer {
  MedsServer(
    this._app,
    this.meds, {
    Map<String, Map<String, String>> went = const {},
  }) : _went = went {
    for (final med in meds) {
      _plan(med);
    }
    _app.server
      ..on('GET $familyPath/meds', (_) => listToJson(meds))
      ..on('GET $familyPath/doses', (request) => listToJson(_asked(request)))
      ..on('POST $familyPath/meds', (request) {
        final med = {...medJson('new', since: 0), ...request.body! as Json};
        _countBox(med);
        meds.add(med);
        _plan(med);
        return med;
      });
  }

  final TestApp _app;
  final Map<String, Map<String, String>> _went;
  String get _me => _app.read(familyProvider).requireValue.value.myId;
  final List<Json> meds;
  final doses = <Json>[];

  Json med(String id) => meds.firstWhere((med) => med['id'] == id);
  Json dose(String id) => doses.firstWhere((dose) => dose['id'] == id);

  /// Somebody else is quicker: whoever presses for this dose reads [message].
  void isTakenBefore(
    String id, {
    required String by,
    required String at,
    required String message,
  }) => _app.server.on(
    'POST $familyPath/doses/$id',
    (_) => {
      ...dose(id),
      'state': 'taken',
      'at': at,
      'by': by,
      'counted': false,
      'reason': 'alreadyTaken',
      'message': message,
    },
  );

  void _plan(Json med) {
    final id = med['id'] as String;
    _app.server
      ..on('PATCH $familyPath/meds/$id', (request) {
        med.addAll(request.body! as Json);
        _countBox(med);
        return med;
      })
      ..on('POST $familyPath/meds/$id/restock', (request) {
        final stock = med['stock'] as Json;
        final add = (request.body! as Json)['add'] as num;
        stock
          ..['left'] = (stock['left'] as num) + add
          ..['box'] = add;
        return med;
      })
      ..on('DELETE $familyPath/meds/$id', (_) {
        meds.remove(med);
        doses.removeWhere((dose) => dose['medId'] == id);
        return null;
      });
    if (med['waiting'] == true) return;
    for (final dose in dosesJson(med, went: _went[id] ?? const {})) {
      doses.add(dose);
      _app.server.on('POST $familyPath/doses/${dose['id']}', (request) {
        final answer = request.body! as Json;
        final state = answer.str('state');
        final at = answer.time('at');
        final isLate = at.isAfter(dose.time('dueAt').add(Dose.onTime));
        dose
          ..['state'] = state == 'taken' && isLate ? 'late' : state
          ..['at'] = state == 'due' ? null : timeToJson(at)
          ..['by'] = state == 'due' ? null : _me;
        return {...dose, 'counted': true};
      });
    }
  }

  static void _countBox(Json med) {
    final stock = med['stock'] as Json?;
    stock?.putIfAbsent('box', () => stock['left']);
  }

  List<Json> _asked(FakeRequest request) {
    final FakeRequest(:query) = request;
    final from = query['from'] ?? dayFromToday(-7);
    final to = query['to'] ?? dayFromToday(7);
    return [
      for (final dose in doses)
        if ((query['memberId'] ?? dose['memberId']) == dose['memberId'] &&
            from.compareTo(dose['day'] as String) <= 0 &&
            to.compareTo(dose['day'] as String) >= 0)
          dose,
    ];
  }
}

/// The doses of a medicine from three weeks ago to the end of next week, with ids like
/// `pressure 0 0900` for the one of today at nine.
List<Json> dosesJson(Json med, {Map<String, String> went = const {}}) => [
  for (var ahead = -21; ahead <= 7; ahead++)
    if (Med.fromJson(med).isTakenOn(_day(ahead)))
      for (final time in (med['times'] as List<Object?>).cast<String>())
        _dose(med, ahead, time, went['$ahead $time']),
];

Json _dose(Json med, int ahead, String time, String? went) {
  final day = _day(ahead);
  final TimeOfDay(:hour, :minute) = timeFromJson(time);
  final dueAt = DateTime(day.year, day.month, day.day, hour, minute);
  final passed = shotTime.difference(dueAt);
  final state =
      went ??
      (passed.isNegative
          ? 'upcoming'
          : passed < const Duration(minutes: 30)
          ? 'due'
          : 'taken');
  final after = switch (state) {
    'taken' || 'skipped' => const Duration(minutes: 5),
    'late' => const Duration(minutes: 75),
    _ => null,
  };
  return {
    'id': '${med['id']}-$ahead-${time.replaceAll(':', '')}',
    'medId': med['id'],
    'memberId': med['memberId'],
    'name': med['name'],
    'dose': med['dose'],
    'note': med['note'],
    'day': dayToJson(day),
    'time': time,
    'dueAt': timeToJson(dueAt),
    'state': state == 'fallen' ? 'skipped' : state,
    'at': after == null ? null : timeToJson(dueAt.add(after)),
    'by': after == null ? null : med['memberId'],
  };
}

DateTime _day(int ahead) =>
    DateTime(shotTime.year, shotTime.month, shotTime.day + ahead);
