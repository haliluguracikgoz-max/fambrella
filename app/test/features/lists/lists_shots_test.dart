import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';
import 'list_samples.dart';

void main() {
  shotGroup('lists', columns: 6);

  shotScreen('lists', 'shopping', '/lists/market', prepare: teachLists);
  shotScreen('lists', 'todo', '/lists/todo', prepare: teachLists);
  shotScreen(
    'lists',
    'shopping-empty',
    '/lists/market',
    prepare: (app) => teachLists(
      app,
      lists: [listJson('market', 'shopping', 'Market', const [])],
    ),
  );
  shotScreen('lists', 'lists', '/lists', prepare: teachLists);
  shotScreen(
    'lists',
    'item',
    '/lists/market',
    prepare: teachLists,
    act: (tester, app) async {
      await tester.longPress(find.text('Kuruyemiş  500 g', findRichText: true));
    },
    looks: const [Look.tr],
  );
}
