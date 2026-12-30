import 'package:clock/clock.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

import '../features/history/days.dart';
import '../support/app.dart';

void main() {
  setUpAll(FbFormat.prepare);

  PersonWords person(
    Json presence, {
    FbLanguage language = FbLanguage.tr,
    Json? locations,
    String id = 'zeynep',
    HistoryDay? today,
  }) => PersonWords.of(
    Member.fromJson({...memberJson(id), 'presence': presence}),
    FbFormat(language),
    locations: Locations.fromJson(locations ?? locationsJson()),
    places: readList(placesJson(), Place.fromJson),
    today: today,
  );

  /// Title and the two parts of the line about somebody.
  (String, String, String?) words(
    Json presence, {
    FbLanguage language = FbLanguage.tr,
    Json? locations,
    String id = 'zeynep',
  }) => withClock(Clock.fixed(shotTime), () {
    final result = person(
      presence,
      language: language,
      locations: locations,
      id: id,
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

  test('an app that is off says so, and nothing about a place', () {
    final off = {
      ...presenceJson('paused', seen: const Duration(days: 2)),
      'off': true,
      'battery': null,
      'ringer': null,
    };
    final (title, what, since) = words(off);
    expect(title, 'Zeynep');
    expect(what, 'Fambrella telefonunda kapalı');
    expect(since, '2 gündür');
    // An emergency comes first.
    final (_, urgent, _) = words({...off, 'state': 'sos'});
    expect(urgent, 'Acil durum');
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

  group('without a place', () {
    /// Zeynep somewhere in the street, heard [heard] ago, seen [seen] ago.
    PersonWords somewhere({
      String motion = 'still',
      Duration heard = Duration.zero,
      Duration seen = Duration.zero,
      HistoryDay? today,
    }) => withClock(Clock.fixed(shotTime), () {
      final locations = locationsJson(who: ['zeynep']);
      final point = ((locations['items'] as List).single as Json)['point'];
      (point as Json)
        ..['motion'] = motion
        ..['at'] = shotTime.subtract(heard).toUtc().toIso8601String();
      return person(
        presenceJson('ok', seen: seen),
        locations: locations,
        today: today,
      );
    });
    final format = FbFormat(FbLanguage.tr);

    test('somebody who moves is on the way, for five minutes', () {
      final now = somewhere(motion: 'vehicle');
      expect(now.title, 'Zeynep yolda');
      expect(now.status(format.l10n), 'Yolda');
      expect(now.below(format), startsWith('Evden '));

      final before = somewhere(
        motion: 'vehicle',
        heard: const Duration(minutes: 6),
      );
      expect(before.title, 'Zeynep');
      expect(before.when, '6 dk önce');
      expect(before.spot, isNull);
    });

    test('somebody who sits still is there while the phone speaks', () {
      const hour = Duration(hours: 1);
      final sitting = somewhere(heard: hour);
      expect(sitting.what, startsWith('Evden '));
      expect(sitting.when, isNull);
      expect(sitting.spot, PersonSpot.elsewhere);

      final silent = somewhere(heard: hour, seen: const Duration(minutes: 31));
      expect(silent.when, '31 dk önce');
      expect(silent.spot, isNull);
    });

    test('the day knows since when', () {
      HistoryDay day(void Function(Recorded day) record) =>
          withClock(Clock.fixed(shotTime), () {
            final recorded = Recorded(todayDay);
            record(recorded);
            return recorded.decoded;
          });
      final zeynep = positions['zeynep']!;
      final moving = day(
        (d) => d
          ..stay('00:00', '09:20', at: homeAt, place: homePlace)
          ..move('09:20', '09:41', 3200, 'vehicle', [homeAt, zeynep]),
      );
      expect(
        somewhere(motion: 'vehicle', today: moving).below(format),
        '21 dakikadır',
      );
      expect(somewhere(today: moving).when, isNull, reason: 'has just arrived');

      final here = day((d) => d.stay('08:30', '09:41', at: zeynep));
      expect(somewhere(today: here).when, '1 saattir');
      final sinceYesterday = day((d) => d.stay('00:00', '09:41', at: zeynep));
      expect(somewhere(today: sinceYesterday).when, 'dünden beri');
      final left = day((d) => d.stay('08:30', '09:41', at: homeAt));
      expect(somewhere(today: left).when, isNull);
    });
  });

  test('knows where I am, for sentences of its own', () {
    PersonSpot? spot(Json presence) => withClock(
      Clock.fixed(shotTime),
      () => person(presence, id: 'ayse').spot,
    );
    expect(spot(presenceJson('ok', place: 'home')), PersonSpot.home);
    expect(
      spot(presenceJson('ok', place: 'grandparents')),
      PersonSpot.elsewhere,
    );
    expect(
      spot(
        presenceJson('ok', place: 'home', seen: const Duration(minutes: 45)),
      ),
      isNull,
      reason: 'Nobody says "you are" about an old position',
    );
  });

  testWidgets(
    'who sees me may go on on the next line, a number not without its '
    'word',
    (tester) async {
      await pumpFb(
        tester,
        look: Look.deLarge,
        (context) => PersonLine(
          withClock(
            Clock.fixed(shotTime),
            () => person(presenceJson('ok'), language: FbLanguage.de),
          ),
          end: context.format.seenBy(5),
        ),
      );
      final line = tester.widget<RichText>(find.byType(RichText)).text;
      // `expect` itself makes no difference between the two spaces.
      expect(line.toPlainText().endsWith('5\u00A0Personen sehen dich'), isTrue);
    },
  );

  testWidgets('a long sentence about who sees me breaks only between words', (
    tester,
  ) async {
    const sentence = '5 pessoas veem onde você está';
    await pumpFb(
      tester,
      look: const Look(language: FbLanguage.pt, textScale: 2),
      (context) => Padding(
        padding: FbSpace.page,
        child: PersonLine(
          withClock(
            Clock.fixed(shotTime),
            () => person(presenceJson('ok'), language: FbLanguage.pt),
          ),
          end: context.format.seenBy(5),
        ),
      ),
    );
    final line = tester.renderObject<RenderParagraph>(find.byType(RichText));
    final text = line.text.toPlainText().replaceAll('\u00A0', ' ');
    expect(text, endsWith(sentence));
    final tops = <double>{};
    var at = text.length - sentence.length;
    for (final word in sentence.split(' ')) {
      final boxes = line.getBoxesForSelection(
        TextSelection(baseOffset: at, extentOffset: at + word.length),
      );
      expect(boxes, hasLength(1), reason: '"$word" stands on one line');
      expect(boxes.single.right, lessThanOrEqualTo(320));
      tops.add(boxes.single.top);
      at += word.length + 1;
    }
    expect(tops.length, greaterThan(1), reason: 'It does not fit on one line');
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
