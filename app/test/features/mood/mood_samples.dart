import 'package:fambrella/features/mood/mood_module.dart';
import 'package:fambrella/features/today/data/today_sources.dart';

import '../../support/app.dart';

Json moodJson(String memberId, int daysAgo, int level, {String? note}) => {
  'memberId': memberId,
  'day': dayToJson(shotTime.subtract(Duration(days: daysAgo))),
  'level': level,
  'note': note,
  'at': ago(Duration(days: daysAgo)),
};

/// A week of the family in `test/support/family.dart`, from Thursday to today. 0 is a
/// day without an answer.
const _week = {
  'ayse': [4, 3, 4, 5, 3, 3, 4],
  'mehmet': [4, 4, 4, 5, 3, 4, 4],
  'zeynep': [3, 2, 4, 4, 2, 2, 5],
  'can': [5, 4, 5, 5, 0, 4, 2],
  'nermin': [3, 4, 3, 4, 4, 0, 5],
  'kemal': [3, 0, 3, 4, 0, 3, 4],
};

/// What they said about it, today and before.
const _notes = {
  'zeynep': {0: 'Yazılı bitti', 1: 'Çok çalıştım'},
  'can': {0: 'Dolgu yapıldı', 1: 'Maç kazandık'},
  'nermin': {0: 'Hepiniz buradaydınız', 2: 'Börek yaptım'},
};

/// [answered] is false when I have not said anything today.
Json weekJson({bool answered = true}) => listToJson([
  for (final MapEntry(key: id, value: levels) in _week.entries)
    for (final (i, level) in levels.indexed)
      if (level > 0 && (answered || id != 'ayse' || i < 6))
        moodJson(id, 6 - i, level, note: _notes[id]?[6 - i]),
]);

/// Twelve people, some of them with long names.
Json largeFamilyJson() => familyJson(
  invited: [
    for (final (i, name) in const [
      'Büyükanneannem Nermin',
      'Maximilian-Alexander',
      'Selin',
      'Emre',
      'Defne',
      'Ömer',
    ].indexed)
      {
        ...memberJson('elif'),
        'id': 'member-$i',
        'userId': 'user-$i',
        'displayName': name,
        'colorIndex': i + 6,
      },
  ],
);

/// The server remembers what the app sends. [week] instead of the usual one.
void teachMoods(TestApp app, {bool answered = true, Json? week}) {
  final moods = readList(week ?? weekJson(answered: answered), (json) => json);
  void forget(String day) => moods.removeWhere(
    (mood) => mood['memberId'] == 'ayse' && mood['day'] == day,
  );
  app.server
    ..on('GET $familyPath/moods', (_) => listToJson(moods))
    ..on('PUT $familyPath/mood', (request) {
      final mood = {...request.body! as Json, 'memberId': 'ayse'};
      forget(mood['day'] as String);
      moods.add(mood);
      return mood;
    })
    ..on('DELETE $familyPath/moods/2026-12-30', (_) {
      forget('2026-12-30');
      return null;
    })
    ..answer('GET $familyPath/mood-reminder', {'enabled': true, 'at': '20:00'})
    ..on('PUT $familyPath/mood-reminder', (request) {
      app.server.answer('GET $familyPath/mood-reminder', request.body);
      return request.body;
    });
}

/// Bugün with nothing but the question. What others add to the day is not taught here.
void onlyMoodToday(TestApp app) => app.replace.add(
  todaySourcesProvider.overrideWithValue([moodModule.today!]),
);
