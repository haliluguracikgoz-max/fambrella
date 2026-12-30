import 'dart:async';
import 'dart:ui' show Size;

import 'package:fambrella/features/feed/data/feed_providers.dart';

import '../../support/app.dart';
import 'feed_samples.dart';

/// One of every type, in the order of the table in `docs/api/core.md`.
final _everything = () {
  (int, int) at(int i) => (21 - i ~/ 4, 45 - (i % 4) * 15);
  final checkin = {'checkinId': 'c', 'kind': 'ask', 'reachable': true};
  final event = {
    'eventId': 'e',
    'title': 'Veli toplantısı',
    'kind': 'event',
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
    ('trip.ended', 'can', null, {'tripId': 't2', 'name': 'Okul'}),
    ('checkin.help', 'nermin', null, {'checkinId': 'h', 'note': null}),
    ('checkin.unanswered', 'kemal', null, {...checkin, 'checkinId': 'a'}),
    (
      'checkin.unanswered',
      'kemal',
      null,
      {'checkinId': 'b', 'kind': 'inactivity', 'reachable': false},
    ),
    ('checkin.settled', 'kemal', 'mehmet', checkin),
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
    ('pet.fed', 'can', null, {'name': 'Pamuk'}),
  ];
  return [
    for (final (i, (type, person, by, data)) in kinds.indexed)
      entryJson(type, at(i).$1, at(i).$2, person: person, by: by, data: data),
  ];
}();

void main() {
  shotGroup('feed', columns: 6);
  shotScreen('feed', 'day', '/feed', prepare: (app) => teachFeed(app, evening));
  shotScreen(
    'feed',
    'everything',
    '/feed',
    looks: [
      for (final look in [Look.tr, Look.trDark, Look.en, Look.ar])
        look.copyWith(size: const Size(360, 1960)),
    ],
    prepare: (app) => teachFeed(app, _everything),
  );
  shotScreen(
    'feed',
    'nothing',
    '/feed',
    prepare: (app) {
      app.server.answer('GET $familyPath/places', listToJson([]));
      teachFeed(app, []);
    },
  );
  shotScreen(
    'feed',
    'one person',
    '/feed?member=zeynep',
    looks: const [Look.tr, Look.ar, Look.trHuge],
    prepare: (app) => teachFeed(app, evening),
  );
  shotScreen(
    'feed',
    'nothing about one',
    '/feed?member=kemal',
    looks: const [Look.tr],
    prepare: (app) => teachFeed(app, evening),
  );
  shotScreen(
    'feed',
    'choosing',
    '/feed',
    looks: const [Look.tr, Look.trDark],
    prepare: (app) => teachFeed(app, evening),
    act: (tester, _) => tester.tap(find.byIcon(FbIcons.funnel)),
  );
  shotScreen(
    'feed',
    'earlier',
    '/feed',
    looks: const [Look.tr],
    prepare: (app) => teachFeed(app, [
      ...visits('Ev', ['mehmet'], (18, 12), kind: 'home', day: 29),
      ...visits('Okul', ['can'], (8, 12), kind: 'school', day: 28),
    ]),
  );
  shotScreen(
    'feed',
    'offline',
    '/feed',
    looks: const [Look.tr],
    prepare: (app) => app.server.isOffline = true,
  );
  shotScreen(
    'feed',
    'saved',
    '/feed',
    looks: const [Look.tr],
    prepare: (app) => teachFeed(app, evening),
    act: (_, app) async {
      app.setOnline(false);
      unawaited(app.read(newestFeedProvider(null).notifier).refresh());
    },
  );
  shotScreen(
    'feed',
    'loading',
    '/feed',
    looks: const [Look.tr],
    prepare: (app) => app.server.on(
      'GET $familyPath/feed',
      (_) => Completer<Object?>().future,
    ),
  );
}
