import 'package:clock/clock.dart';
import 'package:fambrella/features/feed/data/feed_lines.dart';
import 'package:fambrella/features/feed/ui/feed_words.dart';

import '../../support/app.dart';
import 'feed_samples.dart';

/// "SOS | Sürüyor | sos": what the phone of [me] writes at 09:41.
List<String> read(
  List<Json> entries, {
  String me = 'ayse',
  FbLanguage language = FbLanguage.tr,
}) => withClock(Clock.fixed(DateTime(2026, 12, 30, 9, 41)), () {
  final writer = FeedWriter(
    FbFormat(language),
    FamilyState.fromJson(familyJson(me: me)),
  );
  return [
    for (final (day: _, :lines) in foldFeed(entriesOf(entries)))
      for (final line in lines)
        if (writer.write(line) case final words?)
          [
            words.title,
            ?words.detail,
            ?(words.titleTone ?? words.detailTone)?.name,
          ].join(' | '),
  ];
});

void main() {
  setUpAll(FbFormat.prepare);

  test('there are words for every type of the contract', () {
    final writer = FeedWriter(
      FbFormat(FbLanguage.tr),
      FamilyState.fromJson(familyJson()),
    );
    for (final entry in entriesOf(oneOfEach)) {
      expect(writer.write(FeedLine([entry])), isNotNull, reason: entry.type);
    }
  });

  test('red is what still goes on, for a day at most', () {
    final help = {'checkinId': 'a', 'note': 'Düştüm'};
    final timer = {'timerId': 't', 'note': null};
    expect(
      read([
        entryJson('checkin.help', 9, 0, person: 'nermin', data: help),
        entryJson('timer.alerted', 8, 0, person: 'can', data: timer),
      ]),
      ['Yardım lazım | “Düştüm” | sos', 'Süre doldu | Yanıt yok | sos'],
    );
    expect(
      read([
        entryJson('checkin.help', 9, 0, person: 'nermin', data: help),
        entryJson('checkin.ok', 9, 30, person: 'nermin', data: help),
        entryJson('timer.alerted', 8, 0, person: 'can', data: timer),
        entryJson('timer.done', 8, 10, person: 'can', data: timer),
      ]),
      ['Yardım lazım | “Düştüm” · 09:30 İyiyim', 'Süre doldu | 08:10 İyiyim'],
    );
    expect(
      read([
        entryJson('checkin.help', 9, 0, person: 'nermin', data: help, day: 28),
        entryJson('timer.alerted', 8, 0, person: 'can', data: timer, day: 28),
      ]),
      ['Yardım lazım | “Düştüm” | warn', 'Süre doldu | Yanıt yok | warn'],
    );
  });

  test('an end on another day says on which', () {
    final sos = {'sosId': 's', 'kind': 'sos', 'place': null, 'reason': 'safe'};
    final phone = {'pct': 2};
    final timer = {'timerId': 't', 'note': null};
    final trip = {'tripId': 'r', 'name': 'Kadıköy'};
    final entries = [
      entryJson('sos.started', 23, 50, person: 'can', data: sos, day: 29),
      entryJson('sos.ended', 0, 20, person: 'can', data: sos),
      entryJson('timer.alerted', 23, 40, person: 'can', data: timer, day: 28),
      entryJson('timer.done', 0, 10, person: 'can', data: timer, day: 29),
      entryJson('trip.started', 23, 30, person: 'can', data: trip, day: 28),
      entryJson('trip.arrived', 0, 5, person: 'can', data: trip, day: 29),
      entryJson('phone.off', 13, 0, person: 'can', data: phone, day: 28),
      entryJson('phone.on', 14, 30, person: 'can', data: phone, day: 29),
    ];
    expect(read(entries), [
      'SOS | Bugün 00:20 bitti',
      'Süre doldu | Dün 00:10 İyiyim',
      'Kadıköy | Dün 00:05 vardı',
      'Telefon | Dün 14:30 açıldı',
    ]);
    expect(read(entries, language: FbLanguage.en), [
      'SOS | Over since today, 00:20',
      'Time’s up | “I’m OK”, yesterday, 00:10',
      'Kadıköy | Arrived yesterday, 00:05',
      'Phone | On again since yesterday, 14:30',
    ]);
  });

  test('who says that all is well does not hide that nobody answered', () {
    final entry = entryJson(
      'checkin.settled',
      9,
      0,
      person: 'kemal',
      by: 'mehmet',
      data: {'checkinId': 'c', 'kind': 'ask', 'reachable': true},
    );
    expect(read([entry]), ['Konuştum, iyi | Kemal yanıt vermedi | warn']);
    expect(read([entry], me: 'kemal'), [
      'Konuştum, iyi | Yanıt vermedin | warn',
    ]);
  });

  test('of many tasks three are named', () {
    expect(
      read([
        for (final (i, text) in ['a', 'b', 'c', 'd', 'e'].indexed)
          entryJson(
            'task.done',
            9,
            i,
            by: 'ayse',
            data: {'listId': 'l', 'itemId': text, 'text': text},
          ),
      ]),
      ['e, d, c, … | 5 görev yapıldı'],
    );
  });

  test('a point on the map may have no name', () {
    Json trip(String type, int minute) => entryJson(
      'trip.$type',
      9,
      minute,
      person: 'can',
      data: {'tripId': 't', 'name': null},
    );
    expect(read([trip('started', 0)]), ['Yolculuk | Yola çıktı']);
    expect(read([trip('started', 0), trip('ended', 30)]), [
      'Yolculuk | 09:30 bitti',
    ]);
  });
}
