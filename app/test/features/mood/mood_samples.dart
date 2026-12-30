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
  'ayse': (null, [4, 3, 4, 5, 3, 3, 4]),
  'mehmet': (null, [4, 4, 4, 5, 3, 4, 4]),
  'zeynep': ('Yazılı bitti', [3, 2, 4, 4, 2, 2, 5]),
  'can': ('Dolgu yapıldı', [5, 4, 5, 5, 0, 4, 2]),
  'nermin': ('Hepiniz buradaydınız', [3, 4, 3, 4, 4, 0, 5]),
  'kemal': (null, [3, 0, 3, 4, 0, 3, 4]),
};

/// [answered] is false when I have not said anything today.
Json weekJson({bool answered = true}) => listToJson([
  for (final MapEntry(key: id, value: (note, levels)) in _week.entries)
    for (final (i, level) in levels.indexed)
      if (level > 0 && (answered || id != 'ayse' || i < 6))
        moodJson(id, 6 - i, level, note: i == 6 ? note : null),
]);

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
