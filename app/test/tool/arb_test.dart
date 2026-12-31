import 'package:flutter_test/flutter_test.dart';

import '../../tool/src/arb.dart';

MergeResult _merge(Map<String, String> files) => mergeArbs(
  [
    for (final MapEntry(key: name, value: source) in files.entries)
      ArbFile.parse(name, source),
  ],
  const ['en', 'fr'],
);

void main() {
  test('a text that English no longer has is left out with a note', () {
    final result = _merge({
      'mood_en.arb': '{"moodTitle": "Mood"}',
      'mood_fr.arb': '{"moodTitle": "Humeur", "moodOld": "Avant"}',
    });
    expect(result.problems, isEmpty);
    expect(result.warnings.single, contains('moodOld'));
    expect(result.merged['fr'], {'@@locale': 'fr', 'moodTitle': 'Humeur'});
  });

  test('a language that lacks a text shows the English one', () {
    final result = _merge({
      'mood_en.arb': '{"moodTitle": "Mood"}',
      'mood_fr.arb': '{}',
    });
    expect(result.problems, isEmpty);
    expect(result.missing['fr'], ['moodTitle']);
    expect(result.merged['fr']!['moodTitle'], 'Mood');
  });

  group('stops at', () {
    const faults = {
      'a placeholder with another name': (
        '{"moodOf": "Mood of {name}"}',
        '{"moodOf": "Humeur de {nom}"}',
      ),
      'a plural without "other"': (
        '{"moodDays": "{count, plural, one{one day} other{{count} days}}"}',
        '{"moodDays": "{count, plural, one{un jour}}"}',
      ),
      'a text without the name of its file': (
        '{"title": "Mood"}',
        '{"title": "Humeur"}',
      ),
      'an empty text': ('{"moodTitle": "Mood"}', '{"moodTitle": " "}'),
      'a new line written as a backslash and an n': (
        r'{"moodShare": "Mood:\nfine"}',
        r'{"moodShare": "Humeur :\\nbien"}',
      ),
    };
    for (final MapEntry(key: name, value: (english, french))
        in faults.entries) {
      test(name, () {
        final result = _merge({'mood_en.arb': english, 'mood_fr.arb': french});
        expect(result.problems, isNotEmpty);
      });
    }
  });
}
