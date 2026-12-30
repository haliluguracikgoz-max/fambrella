import 'dart:async';

import 'package:fambrella/modules/lists/list_row.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';
import 'list_samples.dart';

/// The lines of the list from top to bottom, the ticked ones with a tick.
List<String> shown(WidgetTester tester) {
  final rows = find.byType(ListRow).evaluate().toList()
    ..sort((a, b) {
      double top(Element row) =>
          (row.renderObject! as RenderBox).localToGlobal(Offset.zero).dy;
      return top(a).compareTo(top(b));
    });
  return [
    for (final row in rows)
      if (row.widget case ListRow(:final text, :final amount, :final isDone))
        [if (isDone) '✓', text, ?amount].join(' '),
  ];
}

Future<void> openList(WidgetTester tester, TestApp app, String id) async {
  await app.open(tester, path: Links.list(id));
  await tester.pump(const Duration(milliseconds: 500));
}

Future<void> write(WidgetTester tester, String line) async {
  await tester.enterText(find.byType(TextField), line);
  await tester.testTextInput.receiveAction(TextInputAction.next);
  await tester.pump(const Duration(milliseconds: 500));
}

/// Long enough for what was ticked to sink.
Future<void> sink(WidgetTester tester) async {
  for (var i = 0; i < 14; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}

List<Object?> sent(TestApp app, String call, [String? key]) => [
  for (final request in app.server.called(call))
    if (request.body case final Json body) key == null ? body : body[key],
];

void main() {
  const items = '$familyPath/lists/market/items';

  FakeLists market(TestApp app, [List<Json> items = const []]) =>
      teachLists(app, lists: [listJson('market', 'shopping', 'Market', items)]);

  group('writing', () {
    testApp('type, enter, type, enter', (tester, app) async {
      market(app);
      await openList(tester, app, 'market');
      await tester.tap(find.byType(TextField));
      await write(tester, 'Süt x2');
      await write(tester, '2 kg elma');
      await write(tester, 'ekmek');

      expect(shown(tester), ['Süt 2', 'Elma 2 kg', 'ekmek']);
      expect(sent(app, 'POST $items', 'text'), ['Süt', 'Elma', 'ekmek']);
      final field = tester.widget<TextField>(find.byType(TextField));
      expect(field.controller!.text, isEmpty);
      expect(field.focusNode!.hasFocus, isTrue);
    });

    testApp('what is there already is not written twice', (tester, app) async {
      market(app, [itemJson('milk', 'Süt', position: 1)]);
      await openList(tester, app, 'market');
      await write(tester, 'süt');
      expect(shown(tester), ['Süt']);
      expect(app.server.called('POST $items'), isEmpty);

      await write(tester, 'SÜT x3');
      expect(shown(tester), ['Süt 3']);
      expect(sent(app, 'PATCH $items/milk', 'amount'), ['3']);
      await sink(tester);
    });

    testApp('what lies in the basket is needed again', (tester, app) async {
      market(app, [
        itemJson('milk', 'Süt', position: 1, doneAgo: const Duration(days: 1)),
        itemJson('bread', 'Ekmek', position: 2),
      ]);
      await openList(tester, app, 'market');
      expect(shown(tester), ['Ekmek', '✓ Süt']);

      await write(tester, 'Süt');
      await tester.settle();
      expect(shown(tester), ['Ekmek', 'Süt']);
      expect(app.server.called('POST $items'), isEmpty);
    });

    testApp('a message that is pasted becomes lines', (tester, app) async {
      market(app);
      await openList(tester, app, 'market');
      await tester.enterText(
        find.byType(TextField),
        'Süt\n- 3 domates\n\n2. Ekmek\n• 1 kg pirinç\n',
      );
      await tester.pump(const Duration(milliseconds: 500));
      expect(shown(tester), ['Süt', 'Domates 3', 'Ekmek', 'Pirinç 1 kg']);

      await tester.settle();
      await tester.tap(find.text(app.l10n.listsUndo));
      await sink(tester);
      expect(shown(tester), isEmpty);
    });

    testApp('offers what the family usually buys', (tester, app) async {
      market(app, [itemJson('bread', 'Ekmek', position: 1)]).usual = [
        'Ekmek',
        'Simit',
        'Süt',
      ];
      await openList(tester, app, 'market');
      expect(find.byType(FbChip), findsNothing);

      await tester.tap(find.byType(TextField));
      await tester.pump(const Duration(milliseconds: 500));
      await tester.pump(const Duration(milliseconds: 500));
      List<String> offers() => [
        for (final chip in tester.widgetList<FbChip>(find.byType(FbChip)))
          chip.label,
      ];
      expect(offers(), ['Simit', 'Süt', 'Yumurta', 'Peynir']);

      await tester.enterText(find.byType(TextField), '2 litre sü');
      await tester.pump();
      expect(offers(), ['Süt']);
      await tester.tap(find.text('Süt'));
      await tester.pump(const Duration(milliseconds: 500));
      expect(shown(tester), ['Ekmek', 'Süt 2 litre']);
    });

    testApp('says who does it and when, for every next line', (
      tester,
      app,
    ) async {
      teachLists(app, lists: [listJson('todo', 'tasks', 'İşler', const [])]);
      await openList(tester, app, 'todo');
      await tester.tap(find.byType(TextField));
      await tester.pump(const Duration(milliseconds: 500));
      await tester.tap(find.text('Yarın'));
      await tester.dragUntilVisible(
        find.text('Can'),
        find.byType(FbChip).first,
        const Offset(-60, 0),
      );
      await tester.tap(find.text('Can'));
      await write(tester, 'Çöpü çıkar');
      await write(tester, 'Odanı topla');

      expect(sent(app, 'POST $familyPath/lists/todo/items'), [
        for (final text in ['Çöpü çıkar', 'Odanı topla'])
          allOf(
            containsPair('text', text),
            containsPair('assigneeId', 'can'),
            containsPair('dueAt', '2026-12-31'),
          ),
      ]);
    });
  });

  testApp('says once that somebody is not told whose Fambrella is off', (
    tester,
    app,
  ) async {
    app.server.answer('GET $familyPath', familyWithAppOff(['zeynep']));
    teachLists(app, lists: [listJson('todo', 'tasks', 'İşler', const [])]);
    await openList(tester, app, 'todo');
    await tester.tap(find.byType(TextField));
    await tester.pump(const Duration(milliseconds: 500));
    await tester.dragUntilVisible(
      find.text('Zeynep'),
      find.byType(FbChip).first,
      const Offset(-60, 0),
    );
    await tester.tap(find.text('Zeynep'));
    await tester.pump(const Duration(milliseconds: 500));
    final toast = find.text(
      'Zeynep haber alamaz: Fambrella telefonunda kapalı',
    );
    // Only when there is something to hear of.
    expect(toast, findsNothing);
    await write(tester, 'Çöpü çıkar');
    await tester.pump(const Duration(seconds: 1));
    expect(toast, findsOneWidget);

    await sink(tester);
    await sink(tester);
    expect(toast, findsNothing);
    await write(tester, 'Odanı topla');
    await tester.pump(const Duration(seconds: 1));
    expect(toast, findsNothing);
  });

  group('ticking', () {
    testApp('rests for a moment, sinks, and comes back', (tester, app) async {
      market(app, [
        itemJson('milk', 'Süt', position: 1),
        itemJson('bread', 'Ekmek', position: 2),
        itemJson('eggs', 'Yumurta', position: 3),
      ]);
      await openList(tester, app, 'market');
      await tester.tap(findLine('milk'));
      await tester.pump(const Duration(milliseconds: 300));
      expect(shown(tester), ['✓ Süt', 'Ekmek', 'Yumurta']);

      // Another one right after it: both sink together.
      await tester.tap(findLine('bread'));
      await tester.pump(const Duration(milliseconds: 1000));
      expect(shown(tester), ['✓ Süt', '✓ Ekmek', 'Yumurta']);
      await sink(tester);
      expect(shown(tester), ['Yumurta', '✓ Ekmek', '✓ Süt']);

      await tester.tap(findLine('milk'));
      await sink(tester);
      expect(shown(tester), ['Süt', 'Yumurta', '✓ Ekmek']);
      expect(sent(app, 'PATCH $items/milk', 'done'), [true, false]);
    });

    testApp('is later than what one sees, also when the clock is slow', (
      tester,
      app,
    ) async {
      final item = itemJson('milk', 'Süt', position: 1);
      // The phone of somebody else is three minutes ahead.
      item['changedAt'] = timeToJson(shotTime.add(const Duration(minutes: 3)));
      market(app, [item]);
      await openList(tester, app, 'market');
      await tester.tap(findLine('milk'));
      await sink(tester);
      expect(sent(app, 'PATCH $items/milk', 'at'), [
        timeToJson(shotTime.add(const Duration(minutes: 3, milliseconds: 1))),
      ]);
    });

    testApp('finished tasks stand in one line, until one wants to see them', (
      tester,
      app,
    ) async {
      teachLists(
        app,
        lists: [
          listJson('todo', 'tasks', 'İşler', [
            itemJson('room', 'Odanı topla', position: 1),
            itemJson('door', 'Kapıyı boya', position: 2),
            itemJson('mail', 'Kargoyu ver', doneAgo: const Duration(hours: 1)),
          ]),
        ],
      );
      await openList(tester, app, 'todo');
      expect(shown(tester), ['Odanı topla', 'Kapıyı boya']);
      await tester.tap(findLine('door'));
      await sink(tester);
      expect(shown(tester), ['Odanı topla']);
      final many = find.text(app.l10n.listsDone(n: 2));

      await tester.tap(many);
      await tester.settle();
      expect(shown(tester), ['Odanı topla', '✓ Kapıyı boya', '✓ Kargoyu ver']);
      await tester.tap(findLine('mail'));
      await sink(tester);
      expect(shown(tester), ['Kargoyu ver', 'Odanı topla', '✓ Kapıyı boya']);

      await tester.tap(find.text(app.l10n.listsDone(n: 1)));
      await tester.settle();
      expect(shown(tester), ['Kargoyu ver', 'Odanı topla']);
    });

    testApp('the basket can be emptied, and filled again', (tester, app) async {
      market(app, [
        itemJson('milk', 'Süt', position: 1),
        for (final (i, text) in ['Ekmek', 'Yumurta'].indexed)
          itemJson(
            text,
            text,
            position: 2.0 + i,
            amount: '$i',
            doneAgo: Duration(minutes: i + 1),
          ),
      ]);
      await openList(tester, app, 'market');
      expect(shown(tester), ['Süt', '✓ Ekmek 0', '✓ Yumurta 1']);
      await tester.tap(find.text(app.l10n.listsEmptyBasket));
      await sink(tester);
      expect(shown(tester), ['Süt']);

      await tester.tap(find.text(app.l10n.listsUndo));
      await sink(tester);
      expect(shown(tester), hasLength(3));
      expect(shown(tester), containsAll(['✓ Ekmek 0', '✓ Yumurta 1']));
    });
  });

  group('changing', () {
    testApp('a line that is held can be put elsewhere', (tester, app) async {
      final lists = market(app, [
        itemJson('milk', 'Süt', position: 1),
        itemJson('bread', 'Ekmek', position: 2),
        itemJson('eggs', 'Yumurta', position: 3),
      ]);
      await openList(tester, app, 'market');
      final finger = await tester.startGesture(
        tester.getCenter(findLine('eggs')),
      );
      await tester.pump(const Duration(milliseconds: 600));
      await finger.moveBy(const Offset(0, -20));
      await tester.pump(const Duration(milliseconds: 50));
      await finger.moveBy(const Offset(0, -45));
      await tester.pump(const Duration(milliseconds: 400));
      await finger.up();
      await sink(tester);

      expect(shown(tester), ['Süt', 'Yumurta', 'Ekmek']);
      expect(sent(app, 'PATCH $items/eggs', 'position'), [1.5]);

      // Meanwhile somebody else writes something.
      lists.change('market', (items) {
        items.add(itemJson('tea', 'Çay', position: 4));
      });
      await sink(tester);
      expect(shown(tester), ['Süt', 'Yumurta', 'Ekmek', 'Çay']);
    });

    testApp('held and let go, it opens with its amount', (tester, app) async {
      market(app, [itemJson('milk', 'Süt', position: 1, amount: '1')]);
      await openList(tester, app, 'market');
      await tester.longPress(findLine('milk'));
      await tester.settle();
      // Nobody has to look for a second field, and a thing to buy has no day.
      final line = find.widgetWithText(TextField, 'Süt 1');
      expect(find.byType(TextField), findsNWidgets(2));
      expect(find.byType(FbChip), findsNothing);

      await tester.enterText(line, 'Süt 2 litre');
      await tester.tap(find.bySemanticsLabel('Zeynep'));
      await tester.pump();
      await tester.tap(find.text(app.l10n.coreSave));
      await sink(tester);
      expect(shown(tester), ['Süt 2 litre']);
      expect(sent(app, 'PATCH $items/milk'), [
        {'amount': '2 litre', 'assigneeId': 'zeynep', 'at': isA<String>()},
      ]);
    });

    testApp('an amount that nobody would understand stays one', (
      tester,
      app,
    ) async {
      market(app, [itemJson('milk', 'Süt', position: 1, amount: 'bolca')]);
      await openList(tester, app, 'market');
      await tester.longPress(findLine('milk'));
      await tester.settle();
      await tester.enterText(
        find.widgetWithText(TextField, 'Süt bolca'),
        'Keçi sütü bolca',
      );
      await tester.pump();
      await tester.tap(find.text(app.l10n.coreSave));
      await sink(tester);
      expect(sent(app, 'PATCH $items/milk'), [
        {'text': 'Keçi sütü', 'at': isA<String>()},
      ]);
    });

    testApp('a task opens where its face is', (tester, app) async {
      teachLists(
        app,
        lists: [
          listJson('todo', 'tasks', 'İşler', [
            itemJson('room', 'Odanı topla', position: 1, who: 'can', inDays: 0),
            itemJson('door', 'Kapıyı boya', position: 2),
          ]),
        ],
      );
      await openList(tester, app, 'todo');
      expect(find.bySemanticsLabel(app.l10n.listsWho), findsOneWidget);
      await tester.tap(find.bySemanticsLabel('${app.l10n.listsWho} Can'));
      await tester.settle();
      await tester.tap(find.text('Yarın').last);
      // Touched once more, nobody has to do it.
      await tester.tap(find.bySemanticsLabel('Can'));
      await tester.pump();
      await tester.tap(find.text(app.l10n.coreSave));
      await sink(tester);
      expect(sent(app, 'PATCH $familyPath/lists/todo/items/room'), [
        {'assigneeId': null, 'dueAt': '2026-12-31', 'at': isA<String>()},
      ]);
    });

    testApp('somebody whose Fambrella is off gets it, but is not told', (
      tester,
      app,
    ) async {
      app.server.answer('GET $familyPath', familyWithAppOff(['can']));
      market(app, [itemJson('milk', 'Süt', position: 1)]);
      await openList(tester, app, 'market');
      await tester.longPress(findLine('milk'));
      await tester.settle();
      await tester.tap(find.bySemanticsLabel('Zeynep'));
      await tester.pump();
      expect(find.text(app.l10n.coreAppOff), findsNothing);

      await tester.tap(find.bySemanticsLabel('Can'));
      await tester.pump();
      expect(find.text('Can haber alamaz'), findsOneWidget);
      expect(find.text(app.l10n.coreAppOff), findsOneWidget);
      await tester.tap(find.text(app.l10n.coreSave));
      await sink(tester);
      expect(sent(app, 'PATCH $items/milk', 'assigneeId'), ['can']);
    });

    testApp('closed without saving, it stays as it was', (tester, app) async {
      market(app, [itemJson('milk', 'Süt', position: 1)]);
      await openList(tester, app, 'market');
      await tester.longPress(findLine('milk'));
      await tester.settle();
      await tester.enterText(find.widgetWithText(TextField, 'Süt'), 'Ayran');
      await tester.binding.handlePopRoute();
      await sink(tester);
      expect(shown(tester), ['Süt']);
      expect(app.server.called('PATCH $items/milk'), isEmpty);
    });

    testApp('taken off by mistake, it comes back', (tester, app) async {
      market(app, [itemJson('milk', 'Süt', position: 1, amount: '2')]);
      await openList(tester, app, 'market');
      await tester.longPress(findLine('milk'));
      await sink(tester);
      await tester.tap(find.text(app.l10n.listsRemove));
      await sink(tester);
      expect(shown(tester), isEmpty);

      // Meanwhile one can go on writing.
      await tester.tap(find.byType(TextField));
      await write(tester, 'Yoğurt');
      await tester.tap(find.text(app.l10n.listsUndo));
      await sink(tester);
      expect(shown(tester), unorderedEquals(['Süt 2', 'Yoğurt']));
    });

    testApp('a new list opens at once', (tester, app) async {
      teachLists(app, lists: []);
      await app.open(tester, path: '/lists');
      await tester.settle();
      await tester.tap(find.widgetWithText(FbButton, app.l10n.listsNew));
      await tester.settle();
      await tester.tap(find.text(app.l10n.listsKindTasks));
      await tester.enterText(find.byType(TextField), 'Taşınma');
      await tester.pump();
      await tester.tap(find.text(app.l10n.listsCreate));
      await sink(tester);
      expect(find.text('Taşınma'), findsWidgets);
      expect(find.text(app.l10n.listsTodoTitle), findsOneWidget);
      expect(sent(app, 'POST $familyPath/lists'), [
        allOf(containsPair('kind', 'tasks'), containsPair('title', 'Taşınma')),
      ]);
    });

    testApp('a deleted list keeps its face until it is closed', (
      tester,
      app,
    ) async {
      teachLists(
        app,
        lists: [
          listJson('market', 'shopping', 'Market', [itemJson('milk', 'Süt')]),
          listJson('todo', 'tasks', 'İşler', const []),
        ],
      );
      await app.open(tester, path: '/lists');
      await tester.settle();
      await tester.tap(find.text('Market'));
      await tester.settle();
      await tester.tap(find.bySemanticsLabel(app.l10n.coreMore));
      await tester.settle();
      await tester.tap(find.text(app.l10n.listsDelete));
      await tester.settle();
      await tester.tap(find.widgetWithText(FbButton, app.l10n.listsDelete));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(shown(tester), ['Süt']);

      await tester.settle();
      expect(app.path, '/lists');
      expect(find.text('Market'), findsNothing);
      expect(find.text('İşler'), findsOneWidget);
      expect(
        app.server.called('DELETE $familyPath/lists/market'),
        hasLength(1),
      );
    });
  });

  group('from Bugün', () {
    const tasks = 'POST $familyPath/lists/todo/items';

    testApp('a task is written down for today', (tester, app) async {
      teachLists(
        app,
        lists: [
          listJson('market', 'shopping', 'Market', const []),
          listJson('todo', 'tasks', 'İşler', const []),
        ],
      );
      await app.open(tester, path: Links.today);
      unawaited(app.router.push('/lists/tasks'));
      await tester.settle();
      expect(find.text('İşler'), findsWidgets);
      expect(tester.testTextInput.isVisible, isTrue);
      await write(tester, 'Faturayı öde');
      await sink(tester);
      expect(shown(tester), ['Faturayı öde']);
      expect(sent(app, tasks, 'dueAt'), ['2026-12-30']);
      expect(app.server.called('POST $familyPath/lists'), isEmpty);
    });

    testApp('a family without a list for it gets one', (tester, app) async {
      final lists = teachLists(app, lists: []);
      await app.open(tester, path: Links.today);
      unawaited(app.router.push('/lists/tasks'));
      await tester.settle();
      await write(tester, 'Faturayı öde');
      await sink(tester);
      expect(shown(tester), ['Faturayı öde']);
      expect(lists.lists, hasLength(1));
      expect(sent(app, 'POST $familyPath/lists', 'kind'), ['tasks']);
    });
  });

  group('without internet', () {
    testApp('everything works and arrives later, in order', (
      tester,
      app,
    ) async {
      final lists = market(app, [itemJson('milk', 'Süt', position: 1)]);
      await openList(tester, app, 'market');
      app.setOnline(false);
      await write(tester, 'Ekmek');
      await tester.tap(findLine('milk'));
      await sink(tester);
      expect(shown(tester), ['Ekmek', '✓ Süt']);
      expect(lists.itemsOf('market'), hasLength(1));

      app.setOnline(true);
      await sink(tester);
      expect(shown(tester), ['Ekmek', '✓ Süt']);
      expect(lists.itemsOf('market'), hasLength(2));
      expect(sent(app, 'PATCH $items/milk', 'done'), [true]);
    });

    testApp('a list that was deleted meanwhile says so', (tester, app) async {
      final lists = market(app, [itemJson('milk', 'Süt', position: 1)]);
      await openList(tester, app, 'market');
      app.server.on(
        'PATCH $items/milk',
        (_) => throw const FakeError(404, 'not_found', message: 'Liste yok.'),
      );
      lists.lists.clear();
      await tester.tap(findLine('milk'));
      await sink(tester);
      expect(find.text('Liste yok.'), findsOneWidget);
      expect(find.byType(ListRow), findsNothing);
    });
  });

  testApp('says who is out shopping', (tester, app) async {
    teachLists(app);
    await openList(tester, app, 'market');
    expect(find.text('Kemal alışverişte'), findsOneWidget);
    // Ten minutes without a tick: he is on his way home.
    await tester.pump(const Duration(minutes: 8));
    expect(find.text('Kemal alışverişte'), findsOneWidget);
    await tester.pump(const Duration(minutes: 2));
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Kemal alışverişte'), findsNothing);
  });

  testApp('what is due stands in Bugün', (tester, app) async {
    teachLists(
      app,
      lists: [
        listJson('todo', 'tasks', 'İşler', [
          itemJson('mine', 'Kombi servisini ara', who: 'ayse', inDays: 0),
          itemJson('late', 'Faturayı öde', position: 1, inDays: -1),
          itemJson('his', 'Pasta al', position: 2, who: 'mehmet', inDays: 0),
          itemJson('later', 'Kolileri al', position: 3, inDays: 2),
        ]),
      ],
    );
    await app.open(tester, path: Links.today);
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text('Kombi servisini ara'), findsOneWidget);
    expect(find.text('Faturayı öde'), findsOneWidget);
    expect(find.text('Dün · İşler'), findsOneWidget);
    expect(find.text('Pasta al'), findsNothing);
    expect(find.text('Kolileri al'), findsNothing);

    // Ticked, it keeps its place for a moment. Then it goes into the line of what is done
    // and can be taken back from there.
    final tick = find.bySemanticsLabel('Faturayı öde');
    await tester.tap(tick);
    await tester.pump(const Duration(seconds: 1));
    expect(tick, findsOneWidget);
    await sink(tester);
    expect(tick, findsNothing);

    await tester.tap(find.text('1 tamamlandı'));
    await tester.pump(const Duration(seconds: 1));
    await tester.tap(tick);
    await sink(tester);
    expect(find.text('1 tamamlandı'), findsNothing);
    expect(find.text('Dün · İşler'), findsOneWidget);
    expect(sent(app, 'PATCH $familyPath/lists/todo/items/late', 'done'), [
      true,
      false,
    ]);
  });
}
