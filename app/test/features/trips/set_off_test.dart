import 'package:fambrella/features/trips/ui/seen_by.dart';

import '../../support/app.dart';
import 'trips.dart';

void main() {
  const post = 'POST $familyPath/trips';
  const estimate = 'POST $familyPath/trips/estimate';

  /// Yesterday at this hour to Üsküdar, seen by Mehmet and Nermin.
  final yesterday = tripJson(
    id: 'yesterday',
    who: 'ayse',
    place: 'grandparents',
    name: 'Üsküdar',
    kind: 'other',
    at: const GeoPoint(41.0245, 29.0153),
    followers: ['mehmet', 'nermin'],
    status: 'arrived',
    started: const Duration(hours: 24, minutes: 10),
    ended: const Duration(hours: 23),
  );
  final mine = tripJson(who: 'ayse', followers: ['mehmet', 'nermin']);

  void usual(TestApp app) => app.server
    ..trips([yesterday])
    ..answer(estimate, {
      'etaAt': ago(const Duration(minutes: -29)),
      'remainingM': 6000,
    })
    ..on(post, (request) {
      final id = (request.body! as Json).str('id');
      final trip = {...mine, 'id': id};
      app.server.trips([trip, yesterday]);
      return trip;
    });

  List<String> rows(WidgetTester tester) => [
    for (final row in tester.widgetList<PlaceRow>(find.byType(PlaceRow)))
      plain(row.name),
  ];
  String? lit(WidgetTester tester) => tester
      .widgetList<PlaceRow>(find.byType(PlaceRow))
      .where((row) => row.isLit)
      .map((row) => plain(row.name))
      .singleOrNull;
  Set<String> seers(WidgetTester tester) =>
      tester.widget<SeenByPicker>(find.byType(SeenByPicker)).chosen;
  Finder face(String name) => find.descendant(
    of: find.byType(SeenByPicker),
    matching: find.byWidgetPredicate((w) => w is FbAvatar && w.name == name),
  );
  FbButton button(WidgetTester tester) =>
      tester.widget(find.widgetWithText(FbButton, 'Yola çık'));

  for (final (look, isBelow) in [(Look.tr, false), (Look.trHuge, true)]) {
    testApp('the time stands ${isBelow ? 'below' : 'beside'} the name, $look', (
      tester,
      app,
    ) async {
      usual(app);
      await app.open(tester, path: Links.setOff());
      await tester.settle();
      final name = tester.getRect(find.text('Üsküdar'));
      final time = tester.getRect(find.widgetWithText(FbButton, '10:10 gibi'));
      expect(time.top >= name.bottom, isBelow);
      // It belongs to its place and can be changed there.
      expect(time.bottom, lessThan(tester.getRect(find.text('Ev')).top));
      await tester.tap(find.text('10:10 gibi'));
      await tester.settle();
      expect(find.byType(FbSheet), findsOneWidget);
    }, look: look);
  }

  testApp('sets off with one tap, like the last time', (tester, app) async {
    usual(app);
    await app.open(tester, path: Links.setOff());
    await tester.settle();
    // The office, where I am, is not offered.
    expect(rows(tester), ['Üsküdar', 'Ev', 'İlkokul', 'Okul', 'Haritadan seç']);
    expect(lit(tester), 'Üsküdar');
    expect(find.text('10:10 gibi'), findsOneWidget);
    expect(seers(tester), {'mehmet', 'nermin'});
    expect(
      find.text('Varana kadar, sonra kendiliğinden biter'),
      findsOneWidget,
    );
    expectTouchable(tester);

    await tester.tap(find.text('Yola çık'));
    await tester.settle();
    final body = app.server.called(post).single.body! as Json;
    expect(body, {
      'id': body['id'],
      'dest': {'placeId': 'grandparents'},
      'followerIds': unorderedEquals(['mehmet', 'nermin']),
    });
    expect(app.path, Links.trip(body.str('id')));
    // Back leads to where one came from, not to the question where to.
    fbGoBack(tester.element(find.text('Yolculuğu bitir')));
    await tester.settle();
    expect(app.path, Links.home);
  });

  testApp('the first time only the close contacts are chosen', (
    tester,
    app,
  ) async {
    await app.open(tester, path: Links.setOff());
    await tester.settle();
    expect(rows(tester).first, 'Ev');
    expect(lit(tester), isNull);
    expect(seers(tester), {'mehmet'});
    expect(button(tester).onPressed, isNull, reason: 'Where to?');

    await tester.tap(find.text('Ev'));
    await tester.settle();
    expect(lit(tester), 'Ev');
    // Nobody can say when, so there is no made-up time.
    expect(find.text('Saat seç'), findsOneWidget);
    expect(button(tester).onPressed, isNotNull);
    await tester.tap(face('Mehmet'));
    await tester.settle();
    expect(button(tester).onPressed, isNull, reason: 'Nobody would see it');
    await tester.tap(face('Zeynep'));
    await tester.settle();
    expect(button(tester).onPressed, isNotNull);
  });

  testApp('comes with the place of the page before', (tester, app) async {
    usual(app);
    await app.open(tester, path: Links.setOff(placeId: 'school'));
    await tester.settle();
    expect(lit(tester), 'Okul');
    expect(app.server.called(estimate).last.body, {
      'dest': {'placeId': 'school'},
    });
  });

  testApp('a time set by hand counts and has no “about”', (tester, app) async {
    usual(app);
    await app.open(tester, path: Links.setOff());
    await tester.settle();
    await tester.tap(find.text('10:10 gibi'));
    await tester.settle();
    expect(find.text('Ne zaman varırsın?'), findsOneWidget);
    await tester.tap(find.text(app.l10n.coreDone));
    await tester.settle();
    expect(find.text('10:10'), findsOneWidget);

    await tester.tap(find.text('Yola çık'));
    await tester.settle();
    final body = app.server.called(post).single.body! as Json;
    expect(body['dueAt'], today(10, 10));
  });

  testApp('another place forgets the time', (tester, app) async {
    usual(app);
    await app.open(tester, path: Links.setOff());
    await tester.settle();
    await tester.tap(find.text('10:10 gibi'));
    await tester.settle();
    await tester.tap(find.text(app.l10n.coreDone));
    await tester.settle();
    await tester.tap(find.text('Ev'));
    await tester.settle();
    expect(find.text('10:10 gibi'), findsOneWidget);
  });

  testApp('asks for the position first when the phone may not say it', (
    tester,
    app,
  ) async {
    usual(app);
    app.phone.core.lacks([Guard.location, Guard.backgroundLocation]);
    app.phone.location.setState(
      const TrackingState(TrackingMode.off, reason: PauseReason.permission),
    );
    await app.open(tester, path: Links.setOff());
    await tester.settle();
    await tester.tap(find.text('Yola çık'));
    await tester.settle();
    expect(app.path, Links.locationDisclosure);
    app.router.pop();
    await tester.settle();
    // Refused: then nobody could see me, so there is no trip that claims it.
    expect(app.path, '/trips/new');
    expect(app.server.called(post), isEmpty);
    expect(
      find.text('Telefonun konumunu göndermeden kimse seni göremez.'),
      findsOneWidget,
    );
  });

  testApp('says at once that it did not work, and never does it later', (
    tester,
    app,
  ) async {
    usual(app);
    await app.open(tester, path: Links.setOff());
    await tester.settle();
    app.setOnline(false);
    await tester.tap(find.text('Yola çık'));
    await tester.settle();
    expect(app.path, '/trips/new');
    expect(find.byType(FbProblem), findsOneWidget);
    app.setOnline(true);
    await tester.settle();
    expect(app.server.called(post), isEmpty);
  });

  testApp('pressing again after a lost answer is the same trip', (
    tester,
    app,
  ) async {
    usual(app);
    app.server.on(post, (_) => throw const LostAnswer());
    await app.open(tester, path: Links.setOff());
    await tester.settle();
    await tester.tap(find.text('Yola çık'));
    await tester.settle();
    expect(app.path, '/trips/new');
    app.server.on(
      post,
      (request) => {...mine, 'id': (request.body! as Json)['id']},
    );
    await tester.tap(find.text('Yola çık'));
    await tester.settle();
    final ids = {
      for (final call in app.server.called(post)) (call.body! as Json)['id'],
    };
    expect(app.server.called(post), hasLength(2));
    expect(ids, hasLength(1));
  });

  testApp('leads to the trip that runs already, begun on another phone', (
    tester,
    app,
  ) async {
    usual(app);
    app.server.on(
      post,
      (_) => throw const FakeError(
        409,
        'conflict',
        details: {'tripId': 'running'},
      ),
    );
    await app.open(tester, path: Links.setOff());
    await tester.settle();
    app.server.answer('GET $familyPath/trips/running', {
      ...mine,
      'id': 'running',
    });
    await tester.tap(find.text('Yola çık'));
    await tester.settle();
    expect(app.path, Links.trip('running'));
    expect(find.text('Zaten yoldasın'), findsOneWidget);
  });

  testApp('offers nobody whose Fambrella is off', (tester, app) async {
    usual(app);
    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          'mehmet': {'presence': presenceJson('paused', off: true)},
        },
      ),
    );
    await app.open(tester, path: Links.setOff());
    await tester.settle();
    expect(face('Mehmet'), findsNothing);
    expect(seers(tester), isNot(contains('mehmet')));
    expect(face('Zeynep'), findsOneWidget);
  });

  // It may have ended a moment ago, and this phone does not know it yet.
  testApp('says whose app is off, and goes on without them', (
    tester,
    app,
  ) async {
    usual(app);
    const words = 'Zeynep: Fambrella bu telefonda kapalı. Başka birini seç.';
    app.server.on(
      post,
      (_) => throw const FakeError(409, 'conflict', message: words),
    );
    await app.open(tester, path: Links.setOff());
    await tester.settle();
    await tester.tap(face('Zeynep'));
    await tester.settle();
    await tester.tap(find.text('Yola çık'));
    await tester.settle();
    expect(find.text(words), findsOneWidget);
    expect(app.path, startsWith('/trips/new'));
    await tester.tap(face('Zeynep'));
    await tester.settle();
    expect(find.text(words), findsNothing);
    expect(button(tester).onPressed, isNotNull);
  });

  testApp('shows my trip instead while I am on one', (tester, app) async {
    app.server.trips([mine]);
    await app.open(tester, path: Links.setOff());
    await tester.settle();
    expect(find.text('Nereye?'), findsNothing);
    expect(find.text('Yolculuğu bitir'), findsOneWidget);
  });

  testApp('a child sets off as well', (tester, app) async {
    usual(app);
    await app.open(tester, path: Links.setOff());
    await tester.settle();
    expect(rows(tester), contains('Ofis'));
    expect(rows(tester), isNot(contains('Okul')), reason: 'She is there');
    // Her mother is her close contact.
    expect(seers(tester), {'ayse'});
    await tester.tap(find.text('Ev'));
    await tester.settle();
    expect(button(tester).onPressed, isNotNull);
  }, me: 'zeynep');
}
