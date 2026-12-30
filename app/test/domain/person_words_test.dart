import 'package:clock/clock.dart';

import '../support/app.dart';

void main() {
  setUpAll(FbFormat.prepare);

  /// Title and the two parts of the line about somebody.
  (String, String, String?) words(
    Json presence, {
    FbLanguage language = FbLanguage.tr,
    Json? locations,
    String id = 'zeynep',
  }) => withClock(Clock.fixed(shotTime), () {
    final result = PersonWords.of(
      Member.fromJson({...memberJson(id), 'presence': presence}),
      FbFormat(language),
      locations: Locations.fromJson(locations ?? locationsJson()),
      places: readList(placesJson(), Place.fromJson),
    );
    return (result.title, result.what, result.when);
  });

  test('home, school and work are sentences', () {
    final (title, what, since) = words(
      presenceJson('ok', place: 'school', since: const Duration(hours: 5)),
    );
    expect(title, 'Zeynep okulda');
    expect(what, 'Okul');
    expect(since, '5 saattir');
  });

  test('a place with a name of its own stands alone, without a suffix', () {
    final (title, what, _) = words(presenceJson('ok', place: 'grandparents'));
    expect(title, 'Zeynep');
    expect(what, 'Üsküdar');
  });

  test('a silent phone says when it was seen instead', () {
    final (title, what, seen) = words(
      presenceJson('ok', place: 'school', seen: const Duration(minutes: 45)),
    );
    expect(title, 'Zeynep');
    expect(what, 'Okul');
    expect(seen, '45 dk önce');
  });

  test('what is wrong comes before where somebody is', () {
    expect(
      words(presenceJson('unreachable', place: 'school')).$2,
      'Ulaşılamıyor',
    );
    expect(words(presenceJson('off', place: 'school')).$2, 'Telefon kapalı');
    expect(words(presenceJson('paused', place: 'school')).$2, 'Koruma kapalı');
    expect(words(presenceJson('sos', place: 'school')).$1, 'Zeynep');
  });

  test('says why somebody is not on the map', () {
    final them = locationsJson(hidden: {'zeynep': 'them'});
    final me = locationsJson(hidden: {'zeynep': 'me'});
    final presence = presenceJson('ok');
    expect(
      words(presence, locations: them).$2,
      isNot(words(presence, locations: me).$2),
    );
  });

  test('moving is only said of somebody who moves now', () {
    final moving = words(presenceJson('ok'), id: 'mehmet');
    expect(moving.$1, startsWith('Mehmet '));
    expect(moving.$3, isNull);
  });

  test('has words in every language', () {
    for (final language in FbLanguage.values) {
      final (title, what, since) = words(
        presenceJson('ok', place: 'school', since: const Duration(hours: 5)),
        language: language,
      );
      expect(title, contains('Zeynep'), reason: '$language');
      expect(what, isNotEmpty);
      expect(since, contains('5'), reason: 'Western digits in $language');
    }
  });
}
