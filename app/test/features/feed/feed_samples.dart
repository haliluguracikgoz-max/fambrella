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

/// The day before, as `design/png/daily/feed-one.png` has it.
final zeynepYesterday = [
  entryJson(
    'mood.set',
    19,
    20,
    person: 'zeynep',
    data: {'day': '2026-12-29', 'level': 4, 'note': 'Yazılıya hazırım'},
    day: 29,
  ),
  ...visits('Ev', ['zeynep'], (17, 58), kind: 'home', day: 29),
  ...visits('Spor salonu', ['zeynep'], (16, 35), until: (17, 40), day: 29),
];

/// One of every type, in the order of the table in `docs/api/core.md`.
final oneOfEach = () {
  (int, int) at(int i) => (21 - i ~/ 4, 45 - (i % 4) * 15);
  final checkin = {'checkinId': 'c', 'kind': 'ask', 'reachable': true};
  final event = {
    'eventId': 'e',
    'title': 'Veli toplantısı',
    'kind': 'appointment',
    'allDay': false,
    'startsAt': timeToJson(DateTime(2027, 1, 7, 15, 30)),
  };
  final dose = {'medId': 'm', 'name': 'Antibiyotik', 'dueAt': today(9)};
  final kinds = <(String, String?, String?, Json)>[
    ('member.joined', 'kemal', 'kemal', {'name': 'Kemal', 'role': 'elder'}),
    ('member.left', 'gone', 'gone', {'name': 'Selin', 'role': 'adult'}),
    ('member.role', 'nermin', 'ayse', {'role': 'elder'}),
    ('place.added', null, 'mehmet', placeJson('Kuzguncuk')),
    ('place.left', 'can', null, placeJson('Ev', 'home')),
    ('trip.started', 'ayse', null, {'tripId': 't1', 'name': 'Ofis'}),
    (
      'trip.ended',
      'can',
      null,
      {'tripId': 't2', 'name': null, 'by': 'traveller'},
    ),
    ('checkin.help', 'nermin', null, {'checkinId': 'h', 'note': null}),
    ('checkin.unanswered', 'kemal', null, {...checkin, 'checkinId': 'a'}),
    (
      'checkin.unanswered',
      'kemal',
      null,
      {'checkinId': 'b', 'kind': 'inactivity', 'reachable': false},
    ),
    ('checkin.settled', 'can', 'mehmet', checkin),
    (
      'sos.started',
      'zeynep',
      'zeynep',
      {'sosId': 's1', 'kind': 'sos', 'place': 'Kadıköy'},
    ),
    (
      'sos.ended',
      'can',
      'mehmet',
      {'sosId': 's2', 'kind': 'crash', 'reason': 'helped', 'endedBy': 'mehmet'},
    ),
    (
      'siren.rung',
      'zeynep',
      'ayse',
      {'sirenId': 'r1', 'message': 'Eve gel', 'answered': false},
    ),
    (
      'siren.rung',
      'ayse',
      'mehmet',
      {'sirenId': 'r2', 'message': null, 'answered': true},
    ),
    (
      'timer.alerted',
      'zeynep',
      null,
      {'timerId': 'x', 'note': 'Eve yürüyorum'},
    ),
    ('phone.off', 'kemal', null, {'pct': 2}),
    ('phone.on', 'kemal', null, {'pct': 40}),
    ('dose.missed', 'nermin', null, {...dose, 'doseId': 'd1'}),
    ('dose.late', 'nermin', null, {...dose, 'doseId': 'd2'}),
    ('med.low', 'nermin', null, {'medId': 'm', 'name': 'Demir', 'daysLeft': 3}),
    ('mood.set', 'mehmet', 'mehmet', {'day': 'd', 'level': 2, 'note': null}),
    ('event.added', null, 'ayse', event),
    ('event.changed', null, 'can', event),
    ('event.removed', null, 'ayse', event),
    ('list.done', null, 'can', {'listId': 'l', 'title': 'Pazar', 'count': 1}),
    (
      'task.done',
      null,
      'ayse',
      {'listId': 'l', 'itemId': '1', 'text': 'Kombi'},
    ),
    (
      'task.done',
      null,
      'ayse',
      {'listId': 'l', 'itemId': '2', 'text': 'Fatura'},
    ),
  ];
  return [
    for (final (i, (type, person, by, data)) in kinds.indexed)
      entryJson(type, at(i).$1, at(i).$2, person: person, by: by, data: data),
  ];
}();

/// Words that are wider than what the faces leave, and seven at the same place.
final longLines = [
  ...visits('Ev', everybody, (22, 38), kind: 'home'),
  ...visits(
    'Çekmeköy Kütüphanesi',
    ['ayse', 'mehmet', 'zeynep', 'can', 'nermin', 'elif'],
    (18, 55),
    until: (22, 2),
  ),
  entryJson(
    'checkin.settled',
    17,
    0,
    person: 'nermin',
    by: 'mehmet',
    data: {'checkinId': 'c', 'kind': 'ask', 'reachable': true},
  ),
  entryJson(
    'member.role',
    16,
    0,
    person: 'nermin',
    by: 'ayse',
    data: {'role': 'elder'},
  ),
  for (final (i, name) in ['Kombi bakımı', 'Fatura', 'Çiçekler', 'Pil'].indexed)
    entryJson(
      'task.done',
      15,
      i,
      by: 'ayse',
      data: {'listId': 'l', 'itemId': name, 'text': name},
    ),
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
