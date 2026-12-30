import 'package:fambrella/features/feed/data/feed.dart';
import 'package:fambrella/features/feed/data/feed_lines.dart';

import '../../support/app.dart';
import 'feed_samples.dart';

/// "22:38 place.arrived ayse mehmet", with " bis 22:05" when something ended it.
List<String> read(List<dynamic> entries) => [
  for (final (day: _, :lines) in foldFeed(entriesOf(entries.cast())))
    for (final line in lines)
      [
        _clock(line.at),
        line.type,
        ...line.people,
        if (line.end case final end?) '-${_clock(end.at)}',
      ].join(' '),
];

String _clock(DateTime time) {
  final local = time.toLocal();
  String two(int n) => '$n'.padLeft(2, '0');
  return '${two(local.hour)}:${two(local.minute)}';
}

void main() {
  test('the evening of the picture', () {
    final days = foldFeed(entriesOf(evening));
    expect(days.map((day) => day.day), [
      DateTime(2026, 12, 30),
      DateTime(2026, 12, 29),
    ]);
    expect(read(evening), [
      '22:38 place.arrived ayse mehmet zeynep can',
      '22:20 mood.set nermin',
      '18:55 place.arrived ayse mehmet zeynep can -22:05',
      '17:45 list.done mehmet',
      '16:40 place.arrived zeynep -18:05',
      // The question that nobody had answered at 14:05 is over.
      '14:22 checkin.ok nermin',
      '08:24 place.arrived zeynep can -15:10',
      '21:30 dose.missed nermin',
      '18:12 place.arrived mehmet',
    ]);
  });

  group('who comes and goes together', () {
    test('goes apart: one line for each', () {
      expect(
        read([
          ...visits('Okul', ['zeynep'], (8, 20), until: (15, 10)),
          ...visits('Okul', ['can'], (8, 21), until: (12, 30)),
        ]),
        ['08:21 place.arrived can -12:30', '08:20 place.arrived zeynep -15:10'],
      );
    });

    test('some have left, the others are still there', () {
      expect(
        read([
          ...visits('Ev', ['ayse', 'can'], (18, 0), until: (20, 0)),
          ...visits('Ev', ['mehmet', 'zeynep'], (18, 2)),
        ]),
        [
          '18:02 place.arrived mehmet zeynep',
          '18:00 place.arrived ayse can -20:01',
        ],
      );
    });

    test('within two hours after the first, at the time of the first', () {
      expect(
        read([
          ...visits('Ev', ['ayse'], (18, 0)),
          ...visits('Ev', ['can'], (19, 55)),
          ...visits('Ev', ['mehmet'], (20, 5)),
        ]),
        ['20:05 place.arrived mehmet', '18:00 place.arrived ayse can'],
      );
    });

    test('the same person twice is two visits', () {
      expect(
        read([
          ...visits('Ev', ['ayse'], (18, 0), until: (18, 3)),
          ...visits('Ev', ['ayse'], (18, 7)),
        ]),
        ['18:07 place.arrived ayse', '18:00 place.arrived ayse -18:03'],
      );
    });

    test('leaving in the morning is news until they arrive', () {
      final morning = [
        ...visits('Ev', ['zeynep', 'can'], (18, 0), day: 29),
        for (final (i, person) in ['zeynep', 'can'].indexed)
          entryJson(
            'place.left',
            8,
            5 + i,
            person: person,
            data: placeJson('Ev'),
          ),
      ];
      expect(read(morning), [
        '08:05 place.left zeynep can',
        '18:00 place.arrived zeynep can',
      ]);
      expect(
        read([
          ...morning,
          ...visits('Okul', ['zeynep'], (8, 24)),
        ]),
        [
          '08:24 place.arrived zeynep',
          '08:06 place.left can',
          '18:00 place.arrived zeynep can',
        ],
      );
    });
  });

  group('beginning and end', () {
    test('a phone that was off for a while is one line', () {
      expect(
        read([
          entryJson('phone.off', 13, 0, person: 'kemal', data: {'pct': 2}),
          entryJson('phone.off', 13, 5, person: 'can', data: {'pct': 9}),
          entryJson('phone.on', 14, 30, person: 'kemal', data: {'pct': 40}),
        ]),
        ['13:05 phone.off can', '13:00 phone.off kemal -14:30'],
      );
    });

    test('also when it was off for the night', () {
      expect(
        read([
          entryJson(
            'phone.off',
            23,
            0,
            person: 'can',
            data: {'pct': 2},
            day: 29,
          ),
          entryJson('phone.on', 7, 10, person: 'can', data: {'pct': 9}),
        ]),
        ['23:00 phone.off can -07:10'],
      );
    });

    test('a call for help is over when the person says “I’m OK”', () {
      Map<String, Object?> about(String? id) => {'checkinId': id, 'note': null};
      expect(
        read([
          entryJson('checkin.help', 12, 0, person: 'can', data: about('a')),
          entryJson('checkin.ok', 12, 5, person: 'kemal', data: about('b')),
          entryJson('checkin.ok', 12, 20, person: 'can', data: about('a')),
        ]),
        ['12:05 checkin.ok kemal', '12:00 checkin.help can -12:20'],
      );
    });

    test('an SOS that ended after midnight does not go on', () {
      expect(
        read([
          entryJson(
            'sos.started',
            23,
            50,
            person: 'can',
            data: {'sosId': 's1', 'kind': 'sos', 'place': null},
            day: 29,
          ),
          entryJson(
            'sos.ended',
            0,
            20,
            person: 'can',
            data: {'sosId': 's1', 'kind': 'sos', 'reason': 'safe'},
          ),
        ]),
        ['23:50 sos.started can -00:20'],
      );
    });

    test('of two questions only the answered one is over', () {
      Map<String, Object?> about(String id) => {
        'checkinId': id,
        'kind': 'ask',
        'reachable': true,
        'note': null,
      };
      expect(
        read([
          entryJson(
            'checkin.unanswered',
            10,
            0,
            person: 'can',
            data: about('a'),
          ),
          entryJson(
            'checkin.unanswered',
            12,
            0,
            person: 'can',
            data: about('b'),
          ),
          entryJson(
            'checkin.settled',
            12,
            30,
            person: 'can',
            by: 'ayse',
            data: about('b'),
          ),
        ]),
        ['12:30 checkin.settled can', '10:00 checkin.unanswered can'],
      );
    });

    test('a trip is one line, and none when a place tells of the arrival', () {
      Json trip(String type, int hour, int minute) => entryJson(
        'trip.$type',
        hour,
        minute,
        person: 'ayse',
        data: {'tripId': 't1', 'name': 'Ofis'},
      );
      expect(read([trip('started', 9, 0)]), ['09:00 trip.started ayse']);
      expect(read([trip('started', 9, 0), trip('ended', 9, 20)]), [
        '09:00 trip.started ayse -09:20',
      ]);
      final whole = [trip('started', 9, 0), trip('arrived', 9, 40)];
      expect(read(whole), ['09:00 trip.started ayse -09:40']);
      expect(
        read([
          ...whole,
          ...visits('Ofis', ['ayse'], (9, 41)),
        ]),
        ['09:41 place.arrived ayse'],
      );
      // Somebody else was there before.
      expect(
        read([
          ...whole,
          ...visits('Ofis', ['mehmet'], (9, 41)),
        ]),
        ['09:41 place.arrived mehmet', '09:00 trip.started ayse -09:40'],
      );
    });
  });

  group('the same in a row', () {
    Map<String, Object?> task(String text) => {
      'listId': 'l1',
      'itemId': text,
      'text': text,
    };

    test('becomes one line, the newest first', () {
      final days = foldFeed(
        entriesOf([
          entryJson('task.done', 10, 0, by: 'ayse', data: task('a')),
          entryJson('task.done', 10, 40, by: 'ayse', data: task('b')),
          entryJson('task.done', 11, 20, by: 'ayse', data: task('c')),
        ]),
      );
      final line = days.single.lines.single;
      expect(line.entries.map((entry) => entry.data['text']), ['c', 'b', 'a']);
      expect(_clock(line.at), '11:20');
    });

    test('not across other news, other people or hours', () {
      expect(
        read([
          entryJson('task.done', 10, 0, by: 'ayse', data: task('a')),
          entryJson('phone.off', 10, 5, person: 'can', data: {'pct': 3}),
          entryJson('task.done', 10, 10, by: 'ayse', data: task('b')),
          entryJson('task.done', 10, 20, by: 'can', data: task('c')),
          entryJson('task.done', 12, 0, by: 'can', data: task('d')),
        ]),
        hasLength(5),
      );
    });

    test('two medicines of one time are one missed dose', () {
      Map<String, Object?> dose(String id) => {
        'doseId': id,
        'medId': id,
        'name': id,
        'dueAt': '2026-12-30T18:00:00.000Z',
      };
      expect(
        read([
          entryJson('dose.missed', 21, 30, person: 'kemal', data: dose('a')),
          entryJson('dose.missed', 21, 31, person: 'kemal', data: dose('b')),
          entryJson('dose.missed', 21, 32, person: 'nermin', data: dose('c')),
          entryJson('dose.late', 22, 0, person: 'kemal', data: dose('b')),
        ]),
        [
          '22:00 dose.late kemal',
          '21:32 dose.missed nermin',
          '21:30 dose.missed kemal',
        ],
      );
    });

    test('a sentence is never folded away', () {
      Map<String, Object?> ok([String? note]) => {
        'checkinId': null,
        'note': note,
      };
      expect(
        read([
          entryJson('checkin.ok', 9, 0, person: 'kemal', data: ok()),
          entryJson('checkin.ok', 9, 10, person: 'kemal', data: ok()),
          entryJson('checkin.ok', 9, 20, person: 'kemal', data: ok('Yoldayım')),
        ]),
        ['09:20 checkin.ok kemal', '09:10 checkin.ok kemal'],
      );
    });
  });

  test('an app without health says nothing about it', () {
    final types = [
      for (final (day: _, :lines) in foldFeed(
        entriesOf(evening),
        health: false,
      ))
        for (final line in lines) line.type,
    ];
    expect(types, isNot(contains('mood.set')));
    expect(types, isNot(contains('dose.missed')));
    expect(types, contains('place.arrived'));
  });

  test('a type from the future stands alone', () {
    expect(
      read([
        entryJson('pet.fed', 9, 0, person: 'can'),
        entryJson('pet.fed', 9, 1, person: 'can'),
      ]),
      hasLength(2),
    );
  });

  group('what is loaded has no gap', () {
    FeedEntry entry(int n) => FeedEntry(
      id: '$n',
      at: DateTime.utc(2026, 12, 1, 0, n),
      type: 'task.done',
    );
    FeedPage page(int newest, int oldest, {String? next}) =>
        FeedPage([for (var n = newest; n >= oldest; n--) entry(n)], next: next);
    List<String> ids(Feed feed) => [for (final entry in feed.entries) entry.id];

    final loaded = const Feed()
        .withNewest(page(30, 21, next: 'a'))
        .withOlder(page(20, 11, next: 'b'));

    test('older pages follow', () {
      expect(ids(loaded), [for (var n = 30; n >= 11; n--) '$n']);
      expect(loaded.next, 'b');
    });

    test('something new pushes nothing out', () {
      final after = loaded.withNewest(page(32, 23, next: 'c'));
      expect(ids(after), [for (var n = 32; n >= 11; n--) '$n']);
      expect(after.next, 'b');
    });

    test('what was taken back is gone', () {
      final after = loaded.withNewest(
        FeedPage([entry(30), entry(28), entry(27)], next: 'c'),
      );
      expect(ids(after), [
        '30',
        '28',
        '27',
        for (var n = 26; n >= 11; n--) '$n',
      ]);
    });

    test('after a long time it starts anew instead of hiding a gap', () {
      final after = loaded.withNewest(page(99, 90, next: 'c'));
      expect(ids(after), [for (var n = 99; n >= 90; n--) '$n']);
      expect(after.next, 'c');
    });

    test('one page that holds everything is everything', () {
      final after = loaded.withNewest(page(30, 28));
      expect(ids(after), ['30', '29', '28']);
      expect(after.next, isNull);
    });
  });
}
