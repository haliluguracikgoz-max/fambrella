import '../../support/app.dart';

Json moodJson(String memberId, int daysAgo, int level, {String? note}) => {
  'memberId': memberId,
  'day': dayToJson(shotTime.subtract(Duration(days: daysAgo))),
  'level': level,
  'note': note,
};

/// A week of the family in `test/support/family.dart`.
Json weekJson() => listToJson([
  for (final (i, level) in const [4, 3, 4, 5, 4, 2].indexed)
    moodJson('ayse', i, level, note: i == 0 ? 'Güzel uyudum.' : null),
  for (final (i, level) in const [3, 3, 4, 4].indexed)
    moodJson('mehmet', i + 1, level),
  for (final (i, level) in const [5, 4, 5, 3, 4, 5, 4].indexed)
    moodJson('zeynep', i, level),
  for (final (i, level) in const [2, 3].indexed)
    moodJson('nermin', i * 2, level, note: i == 0 ? 'Dizlerim ağrıyor.' : null),
]);

void teachMoods(TestApp app) => app.server
  ..answer('GET $familyPath/moods', weekJson())
  ..answer('GET $familyPath/mood-reminder', {'enabled': true, 'at': '20:00'})
  ..answer('PUT $familyPath/mood-reminder', null)
  ..answer('PUT $familyPath/mood', null);
