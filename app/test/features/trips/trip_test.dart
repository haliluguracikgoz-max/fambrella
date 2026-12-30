import '../../support/app.dart';
import 'trips.dart';

void main() {
  final mine = tripJson(
    who: 'ayse',
    place: null,
    name: 'Kuzguncuk',
    kind: 'other',
    at: const GeoPoint(41.0357, 29.0301),
    followers: ['nermin', 'mehmet'],
  );
  const minute = Duration(minutes: 1);

  Json question({
    Duration asked = const Duration(minutes: 10),
    String to = 'mehmet',
  }) => checkinJson(
    kind: 'trip_late',
    from: const [],
    to: to,
    asked: asked,
    first: const ['ayse', 'zeynep'],
  );
  final late = tripJson(
    status: 'late',
    awaited: minute * 25,
    remaining: 900,
    checkin: 'question',
  );

  List<T> onMap<T extends MapItem>(WidgetTester tester) => [
    ...tester.widget<FbMap>(find.byType(FbMap)).items.whereType<T>(),
  ];

  group('my own trip', () {
    testApp('says how long, who sees me, and ends', (tester, app) async {
      app.server.trips([mine]);
      await app.open(tester, path: Links.trip('trip'));
      await tester.settle();
      expect(find.text('Yaklaşık 20 dk'), findsOneWidget);
      expect(find.text('Kuzguncuk, 10:00 gibi · 6 km kaldı'), findsOneWidget);
      expect(find.text('Nermin ve Mehmet seni görüyor'), findsOneWidget);
      expect(onMap<MapPin>(tester).single.at, const GeoPoint(41.0357, 29.0301));
      expect(onMap<MapLine>(tester).map((line) => line.dashed), [false, true]);
      expect(onMap<MapPerson>(tester).single.id, 'ayse');
      expectTouchable(tester);

      app.server.on('POST $familyPath/trips/trip/end', (_) {
        final ended = {
          ...mine,
          'status': 'ended',
          'endedBy': 'traveller',
          'endedAt': ago(Duration.zero),
          'remainingM': 900,
        };
        app.server.trips([ended]);
        return ended;
      });
      await tester.tap(find.text('Yolculuğu bitir'));
      await tester.settle();
      expect(find.text('Yolculuğu bitirdin'), findsOneWidget);
      expect(find.text('Yolculuğu bitir'), findsNothing);
      expect(onMap<MapPerson>(tester), isEmpty);
    });

    testApp('stays when ending it did not work', (tester, app) async {
      app.server.trips([mine]);
      await app.open(tester, path: Links.trip('trip'));
      await tester.settle();
      app.setOnline(false);
      await tester.tap(find.text('Yolculuğu bitir'));
      await tester.settle();
      expect(find.byType(FbProblem), findsOneWidget);
      expect(find.text('Yaklaşık 20 dk'), findsOneWidget);
    });

    testApp('says that I have arrived and who knows', (tester, app) async {
      app.server.trips([mine]);
      await app.open(tester, path: Links.trip('trip'));
      await tester.settle();
      app.server
        ..trips([
          {...mine, 'status': 'arrived', 'endedAt': ago(Duration.zero)},
        ])
        ..emit('trip.changed', {'id': 'trip', 'memberId': 'ayse'});
      await tester.settle();
      expect(find.text('Vardın'), findsOneWidget);
      expect(find.text('Nermin ve Mehmet haber aldı'), findsOneWidget);
    });

    testApp('asks whether I am well when I am late', (tester, app) async {
      app.server
        ..checkins([question(to: 'ayse', asked: minute * 2)])
        ..on('POST $familyPath/checkins/question/answer', (_) {
          app.server.checkins([
            {
              ...question(to: 'ayse', asked: minute * 2),
              'state': 'ok',
              'endedBy': 'answer',
              'endedAt': ago(Duration.zero),
            },
          ]);
          return null;
        })
        ..trips([
          {
            ...mine,
            'status': 'late',
            'awaitedAt': ago(minute * 17),
            'checkinId': 'question',
          },
        ]);
      await app.open(tester, path: Links.trip('trip'));
      await tester.settle();
      expect(find.text('İyi misin?'), findsOneWidget);
      expect(find.text('09:24 gibi bekleniyordun'), findsOneWidget);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(
        app.server
            .called('POST $familyPath/checkins/question/answer')
            .single
            .body,
        containsPair('answer', 'ok'),
      );
      expect(find.text('İyi misin?'), findsNothing);
    });

    testApp('stands on my own sheet at home while it runs', (
      tester,
      app,
    ) async {
      app.server.trips([mine]);
      await app.open(tester);
      await tester.settle();
      expect(find.text('Yoldasın, 10:00 gibi'), findsOneWidget);
      app.read(litMemberProvider.notifier).light('ayse');
      await tester.settle();
      expect(find.text('Yaklaşık 20 dk'), findsOneWidget);
      expect(find.text('Yolculuğu bitir'), findsOneWidget);
      // Once is enough.
      expect(find.text('Yoldasın, 10:00 gibi'), findsNothing);
    });
  });

  group('the trip of somebody else', () {
    testApp('says when they will be there, and offers to talk', (
      tester,
      app,
    ) async {
      app.server.trips([tripJson(remaining: 900)]);
      await app.open(tester, path: Links.trip('trip'));
      await tester.settle();
      expect(find.text('Mehmet 10:00 gibi evde'), findsOneWidget);
      expect(find.textContaining('900 m kaldı · '), findsOneWidget);
      expect(find.text('Mesaj'), findsOneWidget);
      expect(find.text('Ara'), findsOneWidget);
      // Only the traveller ends it.
      expect(find.text('Yolculuğu bitir'), findsNothing);
      expect(find.text('Konuştum, iyi'), findsNothing);
      expectTouchable(tester);
    });

    testApp('goes on with every position that comes in', (tester, app) async {
      app.server.trips([tripJson()]);
      await app.open(tester, path: Links.trip('trip'));
      await tester.settle();
      const next = GeoPoint(41.0402, 29.0318);
      app.server.emit('location.updated', {
        'memberId': 'mehmet',
        'approximate': false,
        'point': {
          'at': ago(Duration.zero),
          'lat': next.lat,
          'lng': next.lng,
          'accuracy': 10.0,
          'source': 'live',
        },
      });
      await tester.settle();
      expect(onMap<MapPerson>(tester).single.at, next);
      final [gone, rest] = onMap<MapLine>(tester);
      expect(gone.points.last, next);
      expect(rest.points.first, next);
      // The position of somebody else does not belong to this way.
      final length = gone.points.length;
      app.server.emit('location.updated', {
        'memberId': 'can',
        'approximate': false,
        'point': {
          'at': ago(Duration.zero),
          'lat': 40.9,
          'lng': 29.1,
          'accuracy': 10.0,
          'source': 'live',
        },
      });
      await tester.settle();
      expect(onMap<MapLine>(tester).first.points, hasLength(length));
    });

    testApp('shows nothing of where they are once it is over', (
      tester,
      app,
    ) async {
      app.server.trips([
        tripJson(status: 'arrived', ended: const Duration(hours: 2)),
      ]);
      await app.open(tester, path: Links.trip('trip'));
      await tester.settle();
      expect(find.text('Mehmet vardı'), findsOneWidget);
      expect(onMap<MapPerson>(tester), isEmpty);
      final line = onMap<MapLine>(tester).single;
      expect(
        line.points,
        mehmetsWay,
        reason: 'The way, and not where he is now',
      );
    });

    testApp('calls for me when nobody answers', (tester, app) async {
      app.server
        ..checkins([question()])
        ..trips([late])
        ..answer('POST $familyPath/checkins/question/settle', null);
      await app.open(tester, path: Links.trip('trip'));
      await tester.settle();
      expect(find.text('Mehmet yanıt vermiyor'), findsOneWidget);
      expect(find.text('Ara'), findsOneWidget);
      expect(find.text('Siren'), findsOneWidget);
      expect(find.text('Yanına git'), findsOneWidget);
      expect(
        find.text('Yanıt gelmezse 09:51 olunca bütün aile haber alır'),
        findsOneWidget,
      );
      expectTouchable(tester);
      await tester.tap(find.text('Konuştum, iyi'));
      await tester.settle();
      expect(
        app.server.called('POST $familyPath/checkins/question/settle'),
        hasLength(1),
      );
    });

    testApp('has no siren for whoever may not ring it', (tester, app) async {
      app.server
        ..checkins([question(to: 'can')])
        ..trips([
          {
            ...late,
            'memberId': 'can',
            'followerIds': ['zeynep'],
          },
        ]);
      await app.open(tester, path: Links.trip('trip'));
      await tester.settle();
      expect(find.text('Can yanıt vermiyor'), findsOneWidget);
      expect(find.text('Ara'), findsOneWidget);
      expect(find.text('Siren'), findsNothing);
    }, me: 'zeynep');

    testApp('does not exist for whoever was not chosen', (tester, app) async {
      app.server.on(
        'GET $familyPath/trips/trip',
        (_) => throw const FakeError(404, 'not_found'),
      );
      await app.open(tester, path: Links.trip('trip'));
      await tester.settle();
      expect(find.byType(FbGone), findsOneWidget);
      expect(find.byType(FbMap), findsNothing);
    });
  });

  group('at home', () {
    testApp('one line says who is on the way', (tester, app) async {
      app.server.trips([tripJson()]);
      await app.open(tester);
      await tester.settle();
      await tester.tap(find.text('Mehmet 10:00 gibi evde'));
      await tester.settle();
      expect(app.path, Links.trip('trip'));
    });

    testApp('several people are one line', (tester, app) async {
      app.server.trips([
        tripJson(),
        tripJson(id: 'other', who: 'zeynep', followers: ['ayse']),
      ]);
      await app.open(tester);
      await tester.settle();
      await tester.tap(find.text('2 kişi yolda'));
      await tester.settle();
      await tester.tap(find.text('Zeynep 10:00 gibi evde'));
      await tester.settle();
      expect(app.path, Links.trip('other'));
    });

    testApp('whoever does not answer has a line of their own', (
      tester,
      app,
    ) async {
      app.server
        ..checkins([question()])
        ..trips([
          tripJson(id: 'other', who: 'zeynep', followers: ['ayse']),
          late,
        ]);
      await app.open(tester);
      await tester.settle();
      final urgent = find.text('Mehmet yanıt vermiyor');
      final calm = find.text('Zeynep 10:00 gibi evde');
      expect(urgent, findsOneWidget);
      expect(
        tester.getTopLeft(urgent).dy,
        lessThan(tester.getTopLeft(calm).dy),
      );
    });

    testApp('the way is on the map while the person is lit', (
      tester,
      app,
    ) async {
      app.server.trips([tripJson()]);
      await app.open(tester);
      await tester.settle();
      expect(onMap<MapLine>(tester), isEmpty);
      app.read(litMemberProvider.notifier).light('mehmet');
      await tester.settle();
      expect(onMap<MapLine>(tester), hasLength(2));
      app.read(litMemberProvider.notifier).light('can');
      await tester.settle();
      expect(onMap<MapLine>(tester), isEmpty);
    });

    testApp('nothing is there without a trip', (tester, app) async {
      app.server.trips([tripJson(status: 'arrived', ended: minute)]);
      await app.open(tester);
      await tester.settle();
      expect(find.textContaining('gibi evde'), findsNothing);
    });
  });

  testApp('the list has everybody who lets me see them', (tester, app) async {
    app.server.trips([tripJson()]);
    await app.open(tester, path: '/trips');
    await tester.settle();
    expect(find.text('Mehmet 10:00 gibi evde'), findsOneWidget);
    await tester.tap(find.text('Yola çık'));
    await tester.settle();
    expect(app.path, '/trips/new');
  });
}
