import 'dart:convert';

import 'package:flutter/material.dart';

import '../features/settings/settings_samples.dart';
import '../support/app.dart';

void main() {
  MenuEntry row(
    String name, {
    MenuGroup group = MenuGroup.family,
    int order = 10,
    bool Function(WidgetRef ref)? isVisible,
  }) => MenuEntry(
    group: group,
    order: order,
    icon: FbIcons.mapPin,
    label: (_) => name,
    path: Links.settings,
    isVisible: isVisible,
  );

  void draw(TestApp app, List<MenuEntry> rows) => app.replace.add(
    featureModulesProvider.overrideWithValue(modulesWithMenu(rows)),
  );

  Finder head() => find.textContaining(familyName, findRichText: true);

  testApp('group and order alone say where a row stands', (tester, app) async {
    draw(app, [
      row('A', group: MenuGroup.app),
      row('C', order: 30),
      row('D', group: MenuGroup.safety),
      row('Z', order: 20),
      row('B', order: 40, isVisible: (_) => false),
    ]);
    await app.open(tester, path: Links.menu);
    await tester.settle();
    final words = [
      for (final row in tester.widgetList<FbRow>(find.byType(FbRow))) row.title,
    ];
    expect(words, ['Z', 'C', 'D', 'A']);
  });

  testApp('the head counts the people and leads to them', (tester, app) async {
    app.server.answer(
      'GET $familyPath',
      familyJson(invited: [invitedJson('Selin')]),
    );
    await app.open(tester, path: Links.menu);
    await tester.settle();
    // Whoever is only invited is not counted.
    expect(find.text('6 kişi'), findsOneWidget);
    await tester.tap(find.byType(FbAvatarStack));
    await tester.settle();
    expect(app.path, Links.family);
  });

  testApp('a family of one', (tester, app) async {
    app.server.answer('GET $familyPath', familyJson(who: ['ayse']));
    await app.open(tester, path: Links.menu);
    await tester.settle();
    expect(find.text('Şimdilik yalnızca sen'), findsOneWidget);
    expect(find.byType(FbAvatarStack), findsNothing);
  });

  testApp('without internet and without a saved answer it is still a menu', (
    tester,
    app,
  ) async {
    app.setOnline(false);
    await app.open(tester, path: Links.menu);
    await tester.settle();
    expect(head(), findsOneWidget);
    expect(find.text('Ayarlar'), findsOneWidget);
  });

  testApp('in several families the name opens the list of them', (
    tester,
    app,
  ) async {
    final memberships = [
      membershipJson(),
      {
        'family': {'id': 'parents', 'name': 'Annemler', 'plan': 'free'},
        'memberId': 'ayse',
        'role': 'admin',
      },
    ];
    await app.settings.set(
      'user.memberships',
      jsonEncode(listToJson(memberships)),
    );
    app.server
      ..answer('GET /me', {'user': userJson(), 'memberships': memberships})
      ..answer('GET /families/parents', {
        ...familyJson(who: ['ayse', 'nermin', 'kemal']),
        'family': {
          'id': 'parents',
          'name': 'Annemler',
          'plan': 'free',
          'planUntil': null,
        },
      });
    await app.open(tester, path: Links.menu);
    await tester.settle();
    expect(find.text('6 kişi'), findsOneWidget);

    await tester.tap(head());
    await tester.settle();
    expect(find.text('Hangi aile?'), findsOneWidget);
    await tester.tap(find.text('Annemler'));
    await tester.settle();
    expect(app.path, Links.menu);
    expect(head(), findsNothing);
    expect(find.text('3 kişi'), findsOneWidget);
    expect(app.read(familyIdProvider), 'parents');

    // The rest of the head still leads to the people.
    await tester.tap(find.text('3 kişi'));
    await tester.settle();
    expect(app.path, Links.family);
  });

  testApp('in one family there is nothing to choose', (tester, app) async {
    await app.open(tester, path: Links.menu);
    await tester.settle();
    expect(find.byIcon(FbIcons.caretDown), findsNothing);
    await tester.tap(head());
    await tester.settle();
    expect(app.path, Links.family);
  });
}
