import 'dart:ui' show SemanticsAction, SemanticsActionEvent;

import 'package:fambrella/features/feed/ui/feed_row.dart';
import 'package:flutter/semantics.dart' show CustomSemanticsAction;

import '../../support/app.dart';
import 'feed_samples.dart';

void main() {
  // What a newer server may say one day.
  FakeServer.invented.addAll([
    'pet.fed',
    'garden.watered',
    'list.done.title: 7',
  ]);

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

    await tester.scrollUntilVisible(
      find.text('21:00 dozu alınmamış görünüyor'),
      200,
    );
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

  /// The faces at the end of the line with [title].
  Finder facesOf(String title) => find.descendant(
    of: find.ancestor(of: find.text(title), matching: find.byType(FeedRow)),
    matching: find.byWidgetPredicate(
      (widget) => widget is FbAvatarStack || widget is FbAvatar,
    ),
  );

  testApp('a face shows only what this person did, back shows everybody', (
    tester,
    app,
  ) async {
    teachFeed(app, evening);
    await open(tester, app);
    // Next to the face is enough for a finger.
    await tester.tapAt(
      tester.getCenter(facesOf('Spor salonu').first) + const Offset(-22, 22),
    );
    await tester.settle();
    expect(find.text('Zeynep'), findsWidgets);
    expect(find.text('Bugün'), findsOneWidget);
    expect(find.text('Spor salonu'), findsOneWidget);
    expect(find.text('Yılbaşı alışverişi'), findsNothing);
    // Alone now: she left, not they. And nobody needs her face on every line.
    expect(find.text('22:04 ayrıldı'), findsOneWidget);
    expect(facesOf('Spor salonu'), findsNothing);

    await tester.tap(find.byIcon(FbIcons.arrowLeft));
    await tester.settle();
    expect(find.text('Bugün neler oldu'), findsWidgets);
    expect(find.text('Yılbaşı alışverişi'), findsOneWidget);
  });

  testApp('several faces ask first whom one would like to see', (
    tester,
    app,
  ) async {
    teachFeed(app, evening);
    await open(tester, app);
    await tester.tap(facesOf('Kuzguncuk').first);
    await tester.settle();
    expect(find.text('Kimi görmek istersin?'), findsOneWidget);
    expect(find.text('Nermin'), findsNothing);
    await tester.tap(find.text('Can'));
    await tester.settle();
    expect(find.text('Kimi görmek istersin?'), findsNothing);
    expect(find.text('Okul'), findsOneWidget);
    expect(find.text('Spor salonu'), findsNothing);
  });

  testApp('a screen reader hears the line once and can choose the person', (
    tester,
    app,
  ) async {
    teachFeed(app, evening);
    await open(tester, app);
    final line = tester.getSemantics(
      find.bySemanticsLabel(RegExp('Spor salonu')),
    );
    expect(line.label, contains('16:40'));
    expect(line.label, contains('18:05 ayrıldı'));
    expect(line.label, contains('Zeynep'));
    final actions = line.getSemanticsData().customSemanticsActionIds!;
    expect(
      [for (final id in actions) CustomSemanticsAction.getAction(id)!.label],
      ['Zeynep, yalnızca onu göster'],
    );
    tester.binding.performSemanticsAction(
      SemanticsActionEvent(
        type: SemanticsAction.customAction,
        nodeId: line.id,
        viewId: tester.view.viewId,
        arguments: actions.single,
      ),
    );
    await tester.settle();
    expect(app.path, '/feed');
    expect(find.text('Yılbaşı alışverişi'), findsNothing);
  });

  testApp('a person with nothing to show', (tester, app) async {
    teachFeed(app, evening);
    await open(tester, app, '?member=kemal');
    expect(find.text('Kemal'), findsWidgets);
    expect(find.text('Henüz bir şey olmadı'), findsOneWidget);
    expect(find.text('Evi haritaya ekle'), findsNothing);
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

  testApp('what only a newer app understands is left out', (tester, app) async {
    teachFeed(app, [
      entryJson('pet.fed', 9, 0, person: 'can', data: {'name': 'Pamuk'}),
      // A type we know with other data than we know.
      entryJson(
        'list.done',
        8,
        0,
        by: 'ayse',
        data: {'listId': 'market', 'title': 7, 'count': 1},
      ),
      ...visits('Okul', ['can'], (7, 30), kind: 'school'),
      entryJson('garden.watered', 12, 0, person: 'kemal', day: 29),
    ]);
    await open(tester, app);
    expect(find.byType(FeedRow), findsOneWidget);
    expect(find.text('Okul'), findsOneWidget);
    // Nor is there a day without anything.
    expect(find.text('Dün'), findsNothing);
  });

  testApp('a page full of it is not the end', (tester, app) async {
    teachFeed(app, [
      for (var i = 0; i < 6; i++)
        entryJson('pet.fed', 20 - i, 0, person: 'can', data: {'name': 'Pamuk'}),
      ...visits('Okul', ['can'], (7, 30), kind: 'school'),
    ], perPage: 2);
    await open(tester, app);
    expect(find.text('Henüz bir şey olmadı'), findsNothing);
    expect(find.text('Okul'), findsOneWidget);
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
    // There is no page about her any more.
    await tester.tap(find.byType(FbAvatar));
    await tester.settle();
    expect(app.path, '/feed');
    expect(find.text('Aileden çıkarıldı'), findsOneWidget);
  });

  testApp('the title is the first day', (tester, app) async {
    teachFeed(app, [
      ...visits('Ev', ['mehmet'], (18, 12), kind: 'home', day: 29),
      ...visits('Okul', ['can'], (8, 12), kind: 'school', day: 28),
    ]);
    await open(tester, app);
    expect(find.text('Dün neler oldu'), findsWidgets);
    expect(find.text('28 Aralık Pazartesi'), findsOneWidget);

    teachFeed(app, visits('Okul', ['can'], (8, 12), kind: 'school', day: 28));
    app.server.emit('feed.changed', {'id': 'x'});
    await tester.settle();
    expect(find.text('28 Aralık Pazartesi'), findsWidgets);
    expect(find.text('Ev'), findsNothing);
  });
}
