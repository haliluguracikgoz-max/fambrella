import 'dart:async';

import 'package:fambrella/app/link_opener.dart';

import '../../support/app.dart';

/// `/member/<id>`, from a notification, a widget or another page.
void main() {
  testApp('the address of a person lights them at home', (tester, app) async {
    await app.open(tester);
    app.read(linkOpenerProvider).open('fambrella://member/zeynep');
    await tester.pumpAndSettle();
    expect(app.path, Links.home);
    expect(app.read(litMemberProvider), 'zeynep');
    expect(find.text('Zeynep okulda'), findsOneWidget);
  });

  testApp('whoever is lit stays so while the app learns the same again', (
    tester,
    app,
  ) async {
    await app.open(tester, path: Links.member('zeynep'), leadsTo: Links.home);
    expect(app.read(litMemberProvider), 'zeynep');
    await app.wait(tester, app.read(sessionProvider.notifier).reload());
    await tester.settle();
    expect(app.read(litMemberProvider), 'zeynep');
  });

  testApp('it leads home from every page, and back does not return', (
    tester,
    app,
  ) async {
    await app.open(tester, path: Links.menu);
    unawaited(app.router.push(Links.sharing));
    await tester.pumpAndSettle();
    unawaited(app.router.push(Links.member('can')));
    await tester.pumpAndSettle();
    expect(app.path, Links.home);
    expect(app.read(litMemberProvider), 'can');
    expect(app.router.canPop(), isFalse);
  });

  testApp('with the big buttons it leads to the people one can call', (
    tester,
    app,
  ) async {
    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          'ayse': {'simpleMode': true},
        },
      ),
    );
    await app.settings.set('user.simple', 'on');
    await app.open(tester, leadsTo: Links.simple);
    app.read(linkOpenerProvider).open('fambrella://member/zeynep');
    await tester.pumpAndSettle();
    expect(app.path, '${Links.simple}/call');
    expect(find.text('Zeynep'), findsOneWidget);
    app.router.pop();
    await tester.pumpAndSettle();
    expect(app.path, Links.simple);
  });

  group('what one can do for a person', () {
    Finder action(String label) =>
        find.widgetWithText(FbRoundAction, label, skipOffstage: false);

    testApp('leading the way needs to know exactly where they are', (
      tester,
      app,
    ) async {
      app.server.answer(
        'GET $familyPath/locations',
        locationsJson(approximate: {'zeynep': 1500}, hidden: {'can': 'them'}),
      );
      await app.open(tester, path: Links.member('mehmet'), leadsTo: Links.home);
      await tester.settle();
      expect(action('Yol tarifi'), findsOneWidget);
      for (final id in ['zeynep', 'can']) {
        app.read(litMemberProvider.notifier).light(id);
        await tester.pumpAndSettle();
        expect(action('Yol tarifi'), findsNothing, reason: id);
        expect(action('Ara'), findsOneWidget, reason: id);
      }
    });
  });
}
