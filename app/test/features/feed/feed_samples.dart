import 'package:fambrella/features/feed/data/feed.dart';

import '../../support/app.dart';

/// An entry of today as the server sends it, or of [day] in December. The person is
/// whom it is about; [by] is who did it.
Json entryJson(
  String type,
  int hour,
  int minute, {
  String? person,
  String? by,
  Json data = const {},
  int day = 30,
}) => {
  // The later entry has the greater id, as at the server.
  'id': '$day-${'$hour'.padLeft(2, '0')}$minute-$type-${person ?? by}',
  'at': timeToJson(DateTime(2026, 12, day, hour, minute)),
  'type': type,
  'actorId': by,
  'subjectId': person,
  'data': data,
};

Json placeJson(String name, [String kind = 'other']) => {
  'placeId': name.toLowerCase(),
  'name': name,
  'kind': kind,
};

/// Everybody of [people] arrives, one minute after the other, and leaves again.
List<Json> visits(
  String place,
  List<String> people,
  (int, int) from, {
  (int, int)? until,
  String kind = 'other',
  int day = 30,
}) => [
  for (final (i, person) in people.indexed) ...[
    entryJson(
      'place.arrived',
      from.$1,
      from.$2 + i,
      person: person,
      data: placeJson(place, kind),
      day: day,
    ),
    if (until != null)
      entryJson(
        'place.left',
        until.$1,
        until.$2 + i,
        person: person,
        data: placeJson(place, kind),
        day: day,
      ),
  ],
];

/// The day in `design/screens/daily-more.mjs`.
final evening = [
  ...visits('Ev', ['ayse', 'mehmet', 'zeynep', 'can'], (22, 38), kind: 'home'),
  entryJson(
    'mood.set',
    22,
    20,
    person: 'nermin',
    data: {'day': '2026-12-30', 'level': 5, 'note': 'Hepiniz buradaydınız'},
  ),
  ...visits(
    'Kuzguncuk',
    ['ayse', 'mehmet', 'zeynep', 'can'],
    (18, 55),
    until: (22, 2),
  ),
  entryJson(
    'list.done',
    17,
    45,
    by: 'mehmet',
    data: {'listId': 'nye', 'title': 'Yılbaşı alışverişi', 'count': 14},
  ),
  ...visits('Spor salonu', ['zeynep'], (16, 40), until: (18, 5)),
  entryJson(
    'checkin.ok',
    14,
    22,
    person: 'nermin',
    data: {'checkinId': 'c1', 'note': 'Mutfaktaydım, duymadım'},
  ),
  entryJson(
    'checkin.unanswered',
    14,
    5,
    person: 'nermin',
    data: {'checkinId': 'c1', 'kind': 'ask', 'reachable': true},
  ),
  ...visits('Okul', ['zeynep', 'can'], (8, 24), until: (15, 9), kind: 'school'),
  entryJson(
    'dose.missed',
    21,
    30,
    person: 'nermin',
    data: {
      'doseId': 'd1',
      'medId': 'm1',
      'name': 'Tansiyon ilacı',
      'dueAt': timeToJson(DateTime(2026, 12, 29, 21)),
    },
    day: 29,
  ),
  ...visits('Ev', ['mehmet'], (18, 12), kind: 'home', day: 29),
];

/// The server answers with [entries], the newest first, [perPage] at a time.
void teachFeed(TestApp app, List<Json> entries, {int perPage = 50}) {
  app.server.on('GET $familyPath/feed', (request) {
    final person = request.query['memberId'];
    final all = [
      for (final entry in entries)
        if (person == null ||
            entry['subjectId'] == person ||
            entry['actorId'] == person)
          entry,
    ]..sort((a, b) => '${b['at']}${b['id']}'.compareTo('${a['at']}${a['id']}'));
    final from = int.parse(request.query['before'] ?? '0');
    final to = from + perPage;
    return {
      ...listToJson(all.skip(from).take(perPage)),
      'nextBefore': to < all.length ? '$to' : null,
      'people': [
        {'id': 'gone', 'name': 'Selin', 'colorIndex': 6},
      ],
    };
  });
}

List<FeedEntry> entriesOf(List<Json> json) =>
    [for (final entry in json) FeedEntry.fromJson(entry)]
      ..sort((a, b) => a.isOlderThan(b) ? 1 : -1);
