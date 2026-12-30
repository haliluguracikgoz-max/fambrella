import 'package:flutter/material.dart' show TimeOfDay;

import '../support/app.dart';
import '../support/safety.dart';

void main() {
  final today = DateTime(2026, 12, 30);

  Inactivity still({String? until, bool watches = true, int hours = 4}) =>
      SafetySettings(
        safetyJson(until: until, watches: watches, hours: hours),
      ).inactivity;

  test('off until a day, and on again on that day', () {
    expect(still().worksOn(today), isTrue);
    expect(still(until: '2026-12-31').isPausedOn(today), isTrue);
    expect(still(until: '2026-12-31').worksOn(DateTime(2026, 12, 31)), isTrue);
    expect(still(until: '2026-12-30').worksOn(today), isTrue);
    // Switched off for good, an old day in it means nothing.
    final off = still(until: '2026-12-31', watches: false);
    expect(off.isPausedOn(today), isFalse);
    expect(off.worksOn(today), isFalse);
  });

  test('the first question comes after so many hours, if they fit', () {
    expect(still().fits, isTrue);
    expect(still().firstQuestion, const TimeOfDay(hour: 13, minute: 0));
    expect(still(hours: 13).fits, isTrue);
    expect(still(hours: 14).fits, isFalse);
    expect(
      still().watching(to: const TimeOfDay(hour: 8, minute: 0)).fits,
      isFalse,
    );
  });

  test('what this app does not know goes back unchanged', () {
    final settings = SafetySettings({
      ...safetyJson(),
      'falls': const {'enabled': true},
      'crash': const {'enabled': true, 'sensitivity': 'normal', 'speed': 30},
    });
    final next = settings
        .withCrash(asks: false, sensitivity: CrashSensitivity.high)
        .withInactivity(settings.inactivity.pausing());
    expect(next.json, {
      ...safetyJson(watches: false),
      'falls': {'enabled': true},
      'crash': {'enabled': false, 'sensitivity': 'high', 'speed': 30},
    });
  });

  group('the close contacts, and who hears an alarm first', () {
    FamilyState family(Json kemal) => FamilyState.fromJson(
      familyJson(who: everybody, change: {'kemal': kemal}),
    );
    List<List<String>> of(FamilyState family) {
      final kemal = family.member('kemal')!;
      List<String> ids(List<Member> people) => [
        for (final person in people) person.id,
      ];
      return [
        ids(family.closeContactsOf(kemal)),
        ids(family.alarmContactsOf(kemal)),
      ];
    }

    test('come from the server, in the order of the person', () {
      expect(
        of(
          family({
            'closeContactIds': ['nermin', 'ayse'],
            'alarmContactIds': ['nermin', 'ayse'],
          }),
        ),
        [
          ['nermin', 'ayse'],
          ['nermin', 'ayse'],
        ],
      );
      expect(
        of(
          family({
            'closeContactIds': ['ayse'],
            'alarmContactIds': ['mehmet'],
          }),
        ),
        [
          ['ayse'],
          ['mehmet'],
        ],
        reason: 'nobody was chosen, and the app of the owner is off',
      );
    });

    test('are the same in an answer that was kept from before', () {
      expect(
        of(
          family({
            'closeContactIds': ['ayse'],
          }),
        ),
        [
          ['ayse'],
          ['ayse'],
        ],
      );
    });
  });
}
