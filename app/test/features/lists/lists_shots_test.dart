import 'dart:async';

import 'package:flutter/material.dart';

import '../../support/app.dart';
import 'list_samples.dart';

void main() {
  shotGroup('lists', columns: 6);

  void teachEmpty(TestApp app) => teachLists(
    app,
    lists: [
      listJson('market', 'shopping', 'Market', const []),
      listJson('todo', 'tasks', 'Yapılacaklar', const []),
    ],
  );
  const twoLooks = [Look.tr, Look.trDark];
  const lines = '$familyPath/lists';

  Future<void> write(WidgetTester tester, TestApp app, String text) async {
    // As much as a keyboard takes.
    tester.view.viewInsets = const FakeViewPadding(bottom: 2 * 290);
    addTearDown(tester.view.resetViewInsets);
    await tester.tap(find.byType(TextField));
    await tester.enterText(find.byType(TextField), text);
  }

  Future<void> hold(WidgetTester tester, String itemId) async {
    await tester.reach(findLine(itemId));
    await tester.longPress(findLine(itemId));
  }

  shotScreen('lists', 'shopping', Links.list('market'), prepare: teachLists);
  shotScreen('lists', 'todo', Links.list('todo'), prepare: teachLists);
  shotScreen('lists', 'nothing', Links.list('market'), prepare: teachEmpty);
  shotScreen('lists', 'all lists', '/lists', prepare: teachLists);
  shotScreen(
    'lists',
    'an item',
    Links.list('market'),
    prepare: teachLists,
    act: (tester, app) => hold(tester, 'item-7'),
  );
  shotScreen(
    'lists',
    'a task',
    Links.list('todo'),
    looks: const [Look.tr, Look.trDark, Look.en],
    prepare: teachLists,
    act: (tester, app) => hold(tester, 'item-11'),
  );
  shotScreen(
    'lists',
    'a task app off',
    Links.list('todo'),
    prepare: (app) {
      app.server.answer('GET $familyPath', familyWithAppOff(['kemal']));
      teachLists(app);
    },
    act: (tester, app) async {
      await hold(tester, 'item-11');
      await tester.settle();
      await tester.tap(find.bySemanticsLabel('Kemal').last);
    },
  );
  shotScreen(
    'lists',
    'finished tasks',
    Links.list('todo'),
    looks: twoLooks,
    prepare: _teachFinished,
  );
  shotScreen(
    'lists',
    'finished tasks shown',
    Links.list('todo'),
    looks: twoLooks,
    prepare: _teachFinished,
    act: (tester, app) => tester.tap(find.text(app.l10n.listsDone(n: 3))),
  );
  shotScreen(
    'lists',
    'new list',
    '/lists',
    looks: const [Look.tr, Look.en, Look.ar],
    prepare: teachLists,
    act: (tester, app) => tester.tap(find.bySemanticsLabel(app.l10n.listsNew)),
  );
  shotScreen(
    'lists',
    'writing',
    Links.list('market'),
    looks: const [Look.tr, Look.trDark, Look.trHuge],
    prepare: (app) => teachLists(app).usual = [
      'Ekmek',
      'Süt',
      'Sucuk',
      'Yumurta',
      'Su',
      'Domates',
    ],
    act: (tester, app) => write(tester, app, '2 litre s'),
  );
  shotScreen(
    'lists',
    'writing a task',
    Links.list('todo'),
    looks: const [Look.tr, Look.trDark, Look.ar],
    prepare: teachLists,
    act: (tester, app) => write(tester, app, 'Pasta siparişini al'),
  );
  shotScreen(
    'lists',
    'written app off',
    Links.list('todo'),
    prepare: (app) {
      final family = familyWithAppOff(['ayse'], me: 'mehmet');
      app.server.answer('GET $familyPath', family);
      teachLists(app);
    },
    me: 'mehmet',
    act: (tester, app) async {
      await write(tester, app, 'Pasta siparişini al');
      await tester.pump(const Duration(milliseconds: 500));
      await tester.ensureVisible(find.text('Ayşe'));
      await tester.tap(find.text('Ayşe'));
      await tester.pump();
      await tester.tap(find.byIcon(FbIcons.plus));
      await tester.pump(const Duration(seconds: 1));
    },
  );
  shotScreen(
    'lists',
    'menu',
    Links.list('market'),
    looks: twoLooks,
    prepare: teachLists,
    act: (tester, app) => tester.tap(find.bySemanticsLabel(app.l10n.coreMore)),
  );
  shotScreen(
    'lists',
    'taken off',
    Links.list('market'),
    looks: twoLooks,
    prepare: (app) => teachLists(
      app,
      lists: [
        listJson('market', 'shopping', 'Market', [
          itemJson('milk', 'Süt', position: 1, amount: '2'),
          itemJson('bread', 'Ekmek', position: 2),
          itemJson('eggs', 'Yumurta', position: 3, who: 'mehmet'),
        ]),
      ],
    ),
    act: (tester, app) async {
      await tester.longPress(findLine('bread'));
      await tester.settle();
      await tester.tap(find.text(app.l10n.listsRemove));
    },
  );
  shotScreen(
    'lists',
    'late and long',
    Links.list('todo'),
    looks: const [Look.tr, Look.trHuge],
    prepare: (app) => teachLists(
      app,
      lists: [
        listJson('todo', 'tasks', 'Yeni eve taşınmadan önce yapılacaklar', [
          itemJson(
            'late',
            'Elektrik, su ve doğalgaz aboneliklerini yeni adrese taşı',
            position: 1,
            who: 'mehmet',
            inDays: -1,
          ),
          itemJson('later', 'Nakliyeciyi ara', position: 2, inDays: -20),
          itemJson('today', 'Kolileri al', position: 3, who: 'ayse', inDays: 0),
          itemJson(
            'done',
            'Ev sahibine haber ver',
            position: 4,
            doneAgo: const Duration(hours: 3),
          ),
        ]),
      ],
    ),
  );
  shotScreen(
    'lists',
    'end of the list',
    Links.list('market'),
    looks: twoLooks,
    prepare: teachLists,
    act: (tester, app) =>
        tester.drag(findLine('item-1'), const Offset(0, -400)),
  );
  shotScreen(
    'lists',
    'offline',
    Links.list('market'),
    looks: twoLooks,
    prepare: teachLists,
    act: (tester, app) async {
      app.setOnline(false);
      app.server.emit('list.changed', {'listId': 'market'});
      await tester.pump(const Duration(seconds: 1));
    },
  );
  shotScreen(
    'lists',
    'never seen',
    Links.list('market'),
    looks: const [Look.tr],
    prepare: (app) => app.setOnline(false),
  );
  shotScreen(
    'lists',
    'loading',
    Links.list('market'),
    looks: twoLooks,
    prepare: (app) =>
        app.server.on('GET $lines', (_) => Completer<Object?>().future),
  );
  shotScreen(
    'lists',
    'gone',
    Links.list('gone'),
    looks: const [Look.tr],
    prepare: teachLists,
  );
  shotScreen(
    'lists',
    'no lists',
    '/lists',
    looks: const [Look.tr, Look.en],
    prepare: (app) => teachLists(app, lists: []),
  );
}

/// Most of what there was to do is done.
void _teachFinished(TestApp app) => teachLists(
  app,
  lists: [
    listJson('todo', 'tasks', 'Yapılacaklar', [
      itemJson('tea', 'Çay takımını çıkar', position: 1, inDays: 0),
      itemJson('cake', 'Pastayı al', position: 2, who: 'mehmet', inDays: 1),
      for (final (i, text) in const [
        'Kombi servisini ara',
        'Balkon kapısını tamir ettir',
        'Odanı topla',
      ].indexed)
        itemJson(
          'done-$i',
          text,
          position: 3.0 + i,
          who: i == 2 ? 'can' : null,
          inDays: 0,
          doneAgo: Duration(hours: i + 1),
        ),
    ]),
  ],
);
