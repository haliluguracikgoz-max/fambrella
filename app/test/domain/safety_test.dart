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

  group('who hears first', () {
    FamilyState family(Map<String, Json> change, {List<String>? who}) =>
        FamilyState.fromJson(familyJson(who: who ?? everybody, change: change));

    List<String> first(FamilyState family, String id) => [
      for (final person in firstToHear(family, family.member(id)!)) person.id,
    ];

    test('the chosen ones in their order', () {
      final family_ = family({
        'kemal': {
          'closeContactIds': ['nermin', 'ayse'],
        },
      });
      expect(first(family_, 'kemal'), ['nermin', 'ayse']);
    });

    test('nobody chosen: the owner, for the owner the first adult', () {
      final family_ = family({
        'kemal': {'closeContactIds': <String>[]},
        'ayse': {'closeContactIds': <String>[]},
      });
      expect(first(family_, 'kemal'), ['ayse']);
      expect(first(family_, 'ayse'), ['mehmet']);
    });

    test('not somebody whose app is off, unless they were chosen', () {
      const off = {
        'presence': {'state': 'paused', 'off': true},
      };
      final family_ = family({
        'ayse': {'closeContactIds': <String>[], ...off},
        'kemal': {'closeContactIds': <String>[]},
        'nermin': {
          'closeContactIds': ['ayse'],
        },
      });
      expect(first(family_, 'kemal'), ['mehmet']);
      expect(first(family_, 'nermin'), ['ayse']);
      // With nobody else there it is still them.
      final two = family({'ayse': off}, who: ['ayse', 'kemal']);
      expect(first(two, 'kemal'), ['ayse']);
    });

    test('nobody is there', () {
      expect(first(family({}, who: ['ayse']), 'ayse'), isEmpty);
    });
  });
}
