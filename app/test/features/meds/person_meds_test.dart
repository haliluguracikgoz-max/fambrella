import 'package:fambrella/domain/meds/meds.dart';

import '../../support/app.dart';
import 'meds_samples.dart';

void main() {
  /// Wednesday, 30 December 2026.
  DateTime at(int hour, [int minute = 0, int days = 0]) =>
      DateTime(2026, 12, 30 + days, hour, minute);

  PersonMeds meds(
    List<Json> list, {
    DateTime? now,
    String of = 'ayse',
    Map<String, Map<String, String>> went = const {},
  }) => PersonMeds(
    memberId: of,
    meds: list.map(Med.fromJson),
    doses: [
      for (final med in list)
        for (final dose in dosesJson(med, went: went[med['id']] ?? const {}))
          Dose.fromJson(dose),
    ],
    now: now ?? at(9, 41),
  );

  List<String> names(Iterable<Dose> doses) => [
    for (final dose in doses) '${dose.name} ${timeOfDayToJson(dose.time)}',
  ];

  group('what waits for an answer', () {
    test('a dose that is due', () {
      final mine = meds([antibiotic(), thyroid(), magnesium()]);
      expect(names(mine.due!.doses), ['Antibiyotik 09:30']);
      expect(mine.missed, isNull);
      expect(mine.waiting, hasLength(1));
      expect(mine.next!.name, 'Antibiyotik');
    });

    test('a missed one, until it is history', () {
      PersonMeds nermin(DateTime now) => meds(
        [bloodPressure()],
        of: 'nermin',
        now: now,
        went: const {
          'pressure': {'0 09:00': 'missed', '0 21:00': 'missed'},
        },
      );
      expect(names(nermin(at(9, 41)).missed!.doses), ['Tansiyon ilacı 09:00']);
      expect(nermin(at(9, 41)).due, isNull);
      expect(nermin(at(20, 59)).missed, isNotNull);
      // At nine in the evening the next one is asked for instead, and nobody should
      // take both.
      expect(names(nermin(at(21, 45)).waiting.expand((slot) => slot.doses)), [
        'Tansiyon ilacı 21:00',
      ]);
      expect(nermin(at(8, 59, 1)).missed, isNotNull);
    });

    test('a missed one that has no next one for days: twelve hours', () {
      final weekly = medJson(
        'weekly',
        days: {
          'kind': 'weekdays',
          'list': [3],
        },
        times: ['09:00'],
      );
      const went = {
        'weekly': {'0 09:00': 'missed'},
      };
      expect(meds([weekly], now: at(20, 59), went: went).missed, isNotNull);
      expect(meds([weekly], now: at(21, 1), went: went).missed, isNull);
    });

    test('one that fell away after a journey does not end the one before', () {
      final pressure = [
        medJson('pressure', times: ['09:00', '12:00']),
      ];
      PersonMeds afterwards(String second) => meds(
        pressure,
        now: at(12, 10),
        went: {
          'pressure': {'0 09:00': 'missed', '0 12:00': second},
        },
      );
      expect(names(afterwards('fallen').waiting.expand((slot) => slot.doses)), [
        'pressure 09:00',
      ]);
      // Whoever leaves one out has seen it, and with it the one before.
      expect(afterwards('skipped').waiting, isEmpty);
    });

    test('without internet the time goes on', () {
      final waiting = [
        for (final minute in [29, 30, 59, 60])
          meds([
            medJson('a', times: ['09:30']),
          ], now: at(9, minute)).doses.singleWhere((d) => d.day == at(0)),
      ];
      // What the server said at 09:41 was "due"; the phone knows better later.
      expect(waiting[1].state, DoseState.due);
      expect(waiting[2].state, DoseState.due);
      expect(waiting[3].state, DoseState.missed);
    });
  });

  group('medicines of the same time', () {
    test('are one entry, and only what is still open waits', () {
      final mine = meds(
        [
          medJson('a', name: 'Demir'),
          medJson('b', name: 'Çinko'),
          medJson('c', name: 'B12'),
        ],
        went: const {
          'b': {'0 09:30': 'taken'},
        },
      );
      final slot = mine.due!;
      expect(names(slot.doses), ['Demir 09:30', 'B12 09:30']);
      expect(slot.reminderTag, 'dose:ayse:${at(9, 30).millisecondsSinceEpoch}');
    });
  });

  group('the medicines', () {
    test('stand in the order of their next dose', () {
      final mine = meds([magnesium(), thyroid(), antibiotic()]);
      expect(mine.meds.map((med) => med.name), [
        'Antibiyotik',
        'Magnezyum',
        'Tiroit ilacı',
      ]);
    });

    test('are gone after their last day', () {
      final short = medJson('short', until: 0);
      expect(meds([short]).meds, hasLength(1));
      expect(meds([short], now: at(0, 5, 1)).meds, isEmpty);
    });

    test('that wait for a yes stand last', () {
      final waiting = medJson('waiting', name: 'Yeni', waiting: true);
      final mine = PersonMeds(
        memberId: 'ayse',
        meds: [Med.fromJson(waiting), Med.fromJson(magnesium())],
        doses: dosesJson(magnesium()).map(Dose.fromJson),
        now: at(9, 41),
      );
      expect(mine.meds.map((med) => med.name), ['Magnezyum', 'Yeni']);
    });
  });

  test('the clock is the one of the person, wherever the phone is', () {
    // In New York it is still the evening of the 29th.
    final dose = Dose.fromJson({
      ...dosesJson(medJson('far', times: ['09:00'])).first,
      'day': '2026-12-30',
      'time': '01:00',
      'dueAt': timeToJson(at(9)),
      'state': 'upcoming',
    });
    final far = PersonMeds(
      memberId: 'ayse',
      meds: [
        Med.fromJson(medJson('far', times: ['01:00'])),
      ],
      doses: [dose],
      now: at(7, 41),
    );
    expect(far.clock, at(23, 41, -1));
    expect(far.today, at(0, 0, -1));
  });

  group('how long the box lasts', () {
    // The same cases as in `server/src/modules/meds/schedule.test.ts`: phone and
    // reminder must say the same.
    int? covered(
      double left, {
      List<String> times = const ['09:00'],
      Json days = const {'kind': 'daily'},
      String? endDate,
      double perDose = 1,
      DateTime? now,
    }) {
      final med = Med.fromJson({
        ...medJson('a', times: times, days: days, left: left, perDose: perDose),
        'startDate': '2027-01-01',
        'endDate': endDate,
      });
      return daysCovered(med, med.stock!, now ?? DateTime(2027, 3, 1, 12));
    }

    test('one a day, before and after the dose of today', () {
      expect(covered(5, now: DateTime(2027, 3, 1, 8, 55)), 5);
      expect(covered(5, now: DateTime(2027, 3, 1, 9, 5)), 5);
      expect(covered(4, now: DateTime(2027, 3, 1, 9, 5)), 4);
    });

    test('several times a day, halves and thirds', () {
      const twice = ['09:00', '21:00'];
      expect(covered(10, times: twice, now: DateTime(2027, 3, 1, 21, 5)), 5);
      expect(covered(9, times: twice), 4);
      expect(covered(30, perDose: 2), 15);
      expect(covered(5, perDose: 0.5), 10);
      expect(covered(1, perDose: 1 / 3), 3);
      expect(covered(0.7, perDose: 0.1), 7);
    });

    test('empty, chosen days, and to the end', () {
      const mondays = {
        'kind': 'weekdays',
        'list': [1],
      };
      expect(covered(0), 0);
      expect(covered(0.5), 0);
      expect(covered(0, times: ['21:00']), 0);
      expect(covered(0, days: mondays), 6);
      expect(covered(1, days: mondays), 13);
      expect(
        covered(2, days: {'kind': 'every', 'n': 3, 'from': '2027-03-01'}),
        8,
      );
      expect(covered(6, endDate: '2027-03-07'), isNull);
      expect(covered(5, endDate: '2027-03-07'), 5);
      expect(covered(1000), isNull);
    });
  });
}
