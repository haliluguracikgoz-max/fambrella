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

  shotScreen('lists', 'shopping', Links.list('market'), prepare: teachLists);
  shotScreen('lists', 'todo', Links.list('todo'), prepare: teachLists);
  shotScreen('lists', 'nothing', Links.list('market'), prepare: teachEmpty);
  shotScreen('lists', 'all lists', '/lists', prepare: teachLists);
  shotScreen(
    'lists',
    'an item',
    Links.list('market'),
    prepare: teachLists,
    act: (tester, app) => tester.longPress(findLine('item-7')),
  );
  shotScreen(
    'lists',
    'a task',
    Links.list('todo'),
    looks: const [Look.tr, Look.trDark, Look.en],
    prepare: teachLists,
    act: (tester, app) => tester.longPress(findLine('item-11')),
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
    'menu',
    Links.list('market'),
    looks: twoLooks,
    prepare: teachLists,
    act: (tester, app) => tester.tap(find.bySemanticsLabel(app.l10n.coreMore)),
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
      app.server.emit('list.changed');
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
