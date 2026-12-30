import 'package:fambrella/features/feed/ui/feed_row.dart';

import '../../support/app.dart';
import 'feed_samples.dart';

void main() {
  Future<void> open(
    WidgetTester tester,
    TestApp app, [
    String more = '',
  ]) async {
    await app.open(tester, path: '/feed$more');
    await tester.settle();
  }

  testApp('the day as a family reads it', (tester, app) async {
    teachFeed(app, evening);
    await open(tester, app);
    expect(find.text('Bugün neler oldu'), findsWidgets);
    expect(
      tester.getTopLeft(find.text('“Hepiniz buradaydınız”').first).dy,
      lessThan(tester.getTopLeft(find.text('Kuzguncuk').first).dy),
    );
    expect(find.text('22:05 ayrıldınız'), findsOneWidget);
    expect(find.text('18:05 ayrıldı'), findsOneWidget);
    expect(find.text('Tamamlandı, 14 ürün'), findsOneWidget);

    // A screen reader hears who it was, although there is only a face to see.
    expect(
      find.bySemanticsLabel(
        RegExp(r'Kuzguncuk[^]*Ayşe, Mehmet, Zeynep ve Can'),
      ),
      findsOneWidget,
    );

    await tester.scrollUntilVisible(find.text('21:00 dozu alınmadı'), 200);
    expect(find.text('Dün'), findsOneWidget);
    expect(find.text('Yanıt vermedi'), findsNothing);
  });

  testApp('something new comes in on top, something taken back goes', (
    tester,
    app,
  ) async {
    teachFeed(app, evening);
    await open(tester, app);
    final ok = entryJson(
      'checkin.ok',
      23,
      10,
      person: 'kemal',
      data: {'checkinId': null, 'note': null},
    );
    teachFeed(app, [...evening, ok]);
    app.server.emit('feed.added', {'entry': ok});
    await tester.settle();
    expect(
      tester.getTopLeft(find.text('İyiyim').first).dy,
      lessThan(tester.getTopLeft(find.text('Ev').first).dy),
    );

    teachFeed(app, evening);
    app.server.emit('feed.changed', {'id': ok['id']});
    await tester.settle();
    expect(find.text('23:10'), findsNothing);
  });

  testApp('only what one person did, and back to everybody', (
    tester,
    app,
  ) async {
    teachFeed(app, evening);
    await open(tester, app);
    await tester.tap(find.byIcon(FbIcons.funnel));
    await tester.settle();
    await tester.tap(find.text('Zeynep'));
    await tester.settle();
    expect(find.text('Spor salonu'), findsOneWidget);
    expect(find.text('Yılbaşı alışverişi'), findsNothing);
    // Alone now: she left, not they.
    expect(find.text('22:04 ayrıldı'), findsOneWidget);

    await tester.tap(find.text('Herkesi göster'));
    await tester.settle();
    expect(find.text('Yılbaşı alışverişi'), findsOneWidget);
  });

  testApp('a person with nothing to show has a way back too', (
    tester,
    app,
  ) async {
    teachFeed(app, evening);
    await open(tester, app, '?member=kemal');
    expect(find.text('Kemal için burada bir şey yok.'), findsOneWidget);
    await tester.tap(find.text('Herkesi göster'));
    await tester.settle();
    expect(find.text('Kuzguncuk'), findsOneWidget);
  });

  List<Json> many(int count) => [
    for (var i = 0; i < count; i++)
      entryJson(
        'list.done',
        20,
        0,
        by: i.isEven ? 'ayse' : 'can',
        day: 30 - i,
        data: {'listId': '$i', 'title': 'Liste $i', 'count': 1},
      ),
  ];

  testApp('what is older comes when somebody scrolls down to it', (
    tester,
    app,
  ) async {
    teachFeed(app, many(60), perPage: 25);
    await open(tester, app);
    expect(app.server.called('GET $familyPath/feed'), hasLength(1));
    await tester.scrollUntilVisible(find.text('Liste 59'), 300, maxScrolls: 60);
    await tester.settle();
    expect(app.server.called('GET $familyPath/feed'), hasLength(3));
    expect(find.byType(FbSkeletonRows), findsNothing);
  });

  testApp('without internet the older part says so and can be asked again', (
    tester,
    app,
  ) async {
    teachFeed(app, many(60), perPage: 25);
    await open(tester, app);
    app.setOnline(false);
    await tester.scrollUntilVisible(
      find.text('Tekrar dene'),
      300,
      maxScrolls: 60,
    );
    app.setOnline(true);
    await tester.settle();
    await tester.ensureVisible(find.text('Tekrar dene'));
    await tester.pump();
    await tester.tap(find.text('Tekrar dene'));
    await tester.settle();
    await tester.scrollUntilVisible(find.text('Liste 30'), 200);
  });

  testApp('a line leads to what it is about', (tester, app) async {
    teachFeed(app, evening);
    await open(tester, app);
    await tester.tap(find.text('Yılbaşı alışverişi'));
    await tester.settle();
    expect(app.path, Links.list('nye'));
  });

  testApp('nothing yet: home is one tap away, for whoever may add it', (
    tester,
    app,
  ) async {
    app.server.answer('GET $familyPath/places', listToJson([]));
    teachFeed(app, []);
    await open(tester, app);
    expect(find.text('Henüz bir şey olmadı'), findsOneWidget);
    expect(find.byIcon(FbIcons.funnel), findsNothing);
    await tester.tap(find.text('Evi haritaya ekle'));
    await tester.settle();
    expect(app.path, '/places');
  });

  testApp('a child is not asked to add a home', me: 'can', (tester, app) async {
    app.server.answer('GET $familyPath/places', listToJson([]));
    teachFeed(app, []);
    await open(tester, app);
    expect(find.text('Henüz bir şey olmadı'), findsOneWidget);
    expect(find.text('Evi haritaya ekle'), findsNothing);
  });

  testApp('a newer server does not break an older app', (tester, app) async {
    teachFeed(app, [
      entryJson('pet.fed', 9, 0, person: 'can', data: {'name': 'Pamuk'}),
      entryJson('garden.watered', 8, 0, person: 'kemal'),
      // A type we know with other data than we know.
      entryJson('list.done', 7, 0, by: 'ayse', data: {'title': 7}),
    ]);
    await open(tester, app);
    expect(find.text('Pamuk'), findsOneWidget);
    expect(find.text('Yeni bir şey oldu'), findsNWidgets(2));
    expect(find.byType(FeedRow), findsNWidgets(3));
  });

  testApp('who has left the family still has a face', (tester, app) async {
    teachFeed(app, [
      entryJson(
        'member.left',
        9,
        0,
        person: 'gone',
        by: 'mehmet',
        data: {'name': 'Selin', 'role': 'adult'},
      ),
    ]);
    await open(tester, app);
    expect(find.text('Aileden çıkarıldı'), findsOneWidget);
    expect(find.bySemanticsLabel(RegExp('Selin')), findsWidgets);
  });
}
