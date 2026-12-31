import 'package:flutter/material.dart' show TextField;

import '../../support/app.dart';
import 'family_samples.dart';

/// Everybody in the family, and what is behind the dots of the family.
void main() {
  Future<void> more(WidgetTester tester, TestApp app) async {
    await tester.tap(find.byTooltip(app.l10n.coreMore));
    await tester.settle();
  }

  Future<void> press(WidgetTester tester, String words) async {
    await tester.tap(find.text(words).last);
    await tester.settle();
  }

  List<(String, String)> rows(WidgetTester tester) => [
    for (final row in tester.widgetList<FbRow>(find.byType(FbRow)))
      (plain(row.title), plain(row.subtitle ?? '')),
  ];

  testApp('I come first, and whoever is invited says for how long', (
    tester,
    app,
  ) async {
    inviteSelin(app);
    await app.open(tester, path: Links.family);
    await tester.settle();
    expect(find.text('6 kişi, 1 davet bekliyor'), findsOneWidget);
    expect(rows(tester), [
      ('Ayşe', 'Sen, ana yönetici'),
      ('Mehmet', 'Yönetici'),
      ('Zeynep', '13–17 yaş'),
      ('Can', '13–17 yaş'),
      ('Nermin', 'Aile büyüğü'),
      ('Kemal', 'Aile büyüğü'),
      ('Selin', 'Davet 31 saat daha geçerli'),
    ]);
  });

  testApp('an app that is off is said in the list as well', (
    tester,
    app,
  ) async {
    app.server.answer(
      'GET $familyPath',
      familyJson(change: {'kemal': appOffJson()}),
    );
    await app.open(tester, path: Links.family);
    await tester.settle();
    expect(rows(tester).last, (
      'Kemal',
      'Fambrella telefonunda kapalı, 2 gündür',
    ));
  });

  if (FbBuild.billing) {
    testApp('whose own app is closed can leave, and nothing else', (
      tester,
      app,
    ) async {
      inviteSelin(app, me: 'mehmet');
      closeApp(app, me: 'mehmet');
      await app.open(tester, path: Links.licence);
      await goToFamily(tester, app);
      expect(app.path, Links.family);
      expect(find.text(app.l10n.familyInvite), findsNothing);
      for (final row in tester.widgetList<FbRow>(find.byType(FbRow))) {
        expect(row.onTap, isNull, reason: row.title);
      }

      await more(tester, app);
      expect(find.text(app.l10n.familyRename), findsNothing);
      expect(find.text(app.l10n.familyJoinOther), findsNothing);
      expect(find.text(app.l10n.familyNewOne), findsNothing);
      await press(tester, app.l10n.familyLeave);
      expect(find.text(app.l10n.familyLeaveBody), findsOneWidget);
    });

    testApp('and a founder can still hand over and delete', (
      tester,
      app,
    ) async {
      closeApp(app);
      await app.open(tester, path: Links.licence);
      await goToFamily(tester, app);
      await more(tester, app);
      expect(find.text(app.l10n.familyDelete), findsOneWidget);
      await press(tester, app.l10n.familyHandOver);
      expect(app.path, Links.handover(familyId));
    });
  }

  testApp('an invitation without a name has a row of its own', (
    tester,
    app,
  ) async {
    app.server.answer(
      'GET $invitesPath',
      listToJson([inviteJson(left: const Duration(minutes: 40))]),
    );
    await app.open(tester, path: Links.family);
    await tester.settle();
    expect(find.text('6 kişi, 1 davet bekliyor'), findsOneWidget);
    expect(rows(tester).last, (
      'İsimsiz davet',
      'Davet 40 dakika daha geçerli',
    ));

    // Its time runs out while somebody looks at it.
    await tester.pump(const Duration(minutes: 41));
    await tester.settle();
    expect(rows(tester).last.$2, 'Davet artık geçerli değil');
  });

  testApp('whoever may not invite sees no codes and is offered nothing', (
    tester,
    app,
  ) async {
    app.server.answer(
      'GET $familyPath',
      familyJson(me: 'zeynep', invited: [invitedJson('Selin')]),
    );
    await app.open(tester, path: Links.family);
    await tester.settle();
    expect(rows(tester).last, ('Selin', app.l10n.coreInvited));
    expect(find.text('Birini davet et'), findsNothing);
    expect(app.server.called('GET $invitesPath'), isEmpty);
    await press(tester, 'Selin');
    expect(app.path, Links.family);

    await more(tester, app);
    expect(find.text('Ailenin adını değiştir'), findsNothing);
    expect(find.text('Aileyi sil'), findsNothing);
    expect(find.text('Aileyi devret'), findsNothing);
    expect(find.text('Aileden ayrıl'), findsOneWidget);
  }, me: 'zeynep');

  testApp('the founder renames it, and hears when that did not work', (
    tester,
    app,
  ) async {
    const call = 'PATCH $familyPath';
    app.server.on(call, (_) => throw const LostAnswer());
    await app.open(tester, path: Links.family);
    await tester.settle();
    await more(tester, app);
    // The founder cannot leave: first somebody else has to take over.
    expect(find.text('Aileden ayrıl'), findsNothing);
    await press(tester, 'Ailenin adını değiştir');
    await tester.enterText(find.byType(TextField), '  Bizimkiler ');
    await tester.pump();
    await press(tester, 'Kaydet');
    expect(find.byType(FbProblem), findsOneWidget);

    app.server.answer(call, familyJson());
    await press(tester, 'Kaydet');
    expect(app.server.called(call).last.body, {'name': 'Bizimkiler'});
    expect(find.byType(FbSheet), findsNothing);
  });

  testApp('the same name again tells nobody', (tester, app) async {
    await app.open(tester, path: Links.family);
    await tester.settle();
    await more(tester, app);
    await press(tester, 'Ailenin adını değiştir');
    await press(tester, 'Kaydet');
    expect(find.byType(FbSheet), findsNothing);
    expect(app.server.called('PATCH $familyPath'), isEmpty);
  });

  testApp('leaving says that no SOS reaches them any more', (
    tester,
    app,
  ) async {
    app.server.answer('POST $familyPath/leave', null);
    await app.open(tester, path: Links.family);
    await tester.settle();
    await more(tester, app);
    await press(tester, 'Aileden ayrıl');
    expect(
      find.textContaining('SOS’un artık buradaki kimseye ulaşmaz'),
      findsOneWidget,
    );
    await press(tester, 'Vazgeç');
    expect(app.server.called('POST $familyPath/leave'), isEmpty);

    // It was the only family.
    app.server.answer('GET /me', {
      'silentSosFrom': null,
      'user': userJson(id: 'mehmet'),
      'memberships': <Json>[],
      'licence': licenceJson(),
    });
    await more(tester, app);
    await press(tester, 'Aileden ayrıl');
    await press(tester, 'Aileden ayrıl');
    expect(app.server.called('POST $familyPath/leave'), hasLength(1));
    expect(app.path, '/start/family');
  }, me: 'mehmet');

  testApp('the family is still there when leaving fails', (tester, app) async {
    app.server.on(
      'POST $familyPath/leave',
      (_) => throw const FakeError(500, 'internal'),
    );
    await app.open(tester, path: Links.family);
    await tester.settle();
    await more(tester, app);
    await press(tester, 'Aileden ayrıl');
    await press(tester, 'Aileden ayrıl');
    expect(app.path, Links.family);
  }, me: 'nermin');

  testApp('the founder hands it over without being asked about the account', (
    tester,
    app,
  ) async {
    await app.open(tester, path: Links.family);
    await tester.settle();
    await more(tester, app);
    await press(tester, 'Aileyi devret');
    expect(app.path, Links.handover(familyId));
    expect(find.text('Sen yönetici olarak ailede kalırsın.'), findsOneWidget);
    expect(find.text('Aileyi de sil'), findsNothing);
  });

  testApp('without a grown-up there is nobody to hand it over to', (
    tester,
    app,
  ) async {
    app.server.answer('GET $familyPath', familyJson(who: ['ayse', 'can']));
    await app.open(tester, path: Links.family);
    await tester.settle();
    await more(tester, app);
    expect(find.text('Aileyi devret'), findsNothing);
    expect(find.text('Aileyi sil'), findsOneWidget);
  });

  testApp('one more family starts with a name or with a code', (
    tester,
    app,
  ) async {
    await app.open(tester, path: Links.family);
    await tester.settle();
    await more(tester, app);
    await press(tester, 'Başka aileye katıl');
    expect(app.path, Links.joinFamily);
    app.router.pop();
    await tester.settle();
    expect(app.path, Links.family);
    await more(tester, app);
    await press(tester, 'Yeni aile kur');
    expect(app.path, Links.newFamily);

    app.server.answer('POST /families', familyJson());
    await tester.enterText(find.byType(TextField), 'Annemler');
    await tester.pump();
    await press(tester, app.l10n.onboardingNewDone);
    // A new family is empty: the next thing is to invite somebody.
    expect(app.path, Links.inviteSomebody);
  });

  testApp('somebody of 13 to 17 can join another family, but founds none', (
    tester,
    app,
  ) async {
    await app.open(tester, path: Links.family);
    await tester.settle();
    await more(tester, app);
    expect(find.text('Başka aileye katıl'), findsOneWidget);
    expect(find.text('Yeni aile kur'), findsNothing);
  }, me: 'can');

  testApp('a child elsewhere hears it on the page', (tester, app) async {
    app.server.on(
      'POST /families',
      (_) => throw const FakeError(403, 'forbidden', message: 'Yalnızca 18'),
    );
    await app.open(tester, path: Links.family);
    await tester.settle();
    await more(tester, app);
    await press(tester, 'Yeni aile kur');
    expect(
      find.text(app.l10n.onboardingNewMinor),
      findsNothing,
      reason: 'whoever is in a family knows how one gets into it',
    );
    await tester.enterText(find.byType(TextField), 'Annemler');
    await tester.pump();
    await press(tester, app.l10n.onboardingNewDone);
    expect(find.text('Yalnızca 18'), findsOneWidget);
    await press(tester, app.l10n.onboardingHaveInvite);
    expect(app.path, Links.joinFamily);
    // Back to the family, and not into the refusal.
    app.router.pop();
    await tester.settle();
    expect(app.path, Links.family);
  });

  testApp('without internet it shows what it knows', (tester, app) async {
    await app.open(tester);
    await tester.settle();
    app.setOnline(false);
    app.router.go(Links.family);
    await tester.settle();
    expect(rows(tester).map((row) => row.$1), contains('Nermin'));
  });
}
