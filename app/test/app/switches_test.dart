import 'package:fambrella/app/gone_page.dart';
import 'package:flutter/material.dart';

import '../features/health/health_samples.dart';
import '../support/app.dart';

/// Runs for both positions of every switch, see `tool/check.sh`:
/// `flutter test --dart-define=FB_HEALTH=false --dart-define=FB_BILLING=false test/app/switches_test.dart`
void main() {
  Set<String> names(TestApp app) => {
    for (final module in app.read(featureModulesProvider)) module.name,
  };

  testApp('a feature that is left out registers nothing', (tester, app) async {
    await app.open(tester);
    expect(names(app).contains('meds'), FbBuild.health);
    expect(names(app).contains('mood'), FbBuild.health);
    expect(names(app), contains('health'), reason: 'the emergency card stays');
    expect(names(app).contains('licence'), FbBuild.billing);

    for (final (path, isThere) in [
      (Links.mood, FbBuild.health),
      (Links.licence, FbBuild.billing),
    ]) {
      app.router.go(path);
      // The first frame still shows the page before.
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      final page = find.byType(GonePage);
      expect(page, isThere ? findsNothing : findsOneWidget, reason: path);
    }
  });

  testApp('the menu says nothing about what is left out', (tester, app) async {
    await app.open(tester, path: Links.menu);
    await tester.pump(const Duration(seconds: 1));
    final words = [
      for (final text in tester.widgetList<Text>(find.byType(Text))) ?text.data,
    ];
    expect(words.contains(app.l10n.medsTitle), FbBuild.health);
  });

  testApp('nor do the settings say anything about money', (tester, app) async {
    await app.open(tester, path: Links.settings);
    await tester.pump(const Duration(seconds: 1));
    expect(
      find.text(app.l10n.licenceTitle),
      FbBuild.billing ? findsOneWidget : findsNothing,
    );
  });

  testApp('where nothing is sold nothing is ever closed', (tester, app) async {
    final ended = licenceJson(state: 'ended');
    app.server
      ..answer('GET /me', {
        'silentSosFrom': null,
        'user': userJson(),
        'memberships': [membershipJson()],
        'licence': ended,
      })
      ..answer('GET /me/licence', ended);
    await app.open(tester);
    await tester.pump(const Duration(seconds: 1));
    expect(app.path, FbBuild.billing ? Links.licence : Links.home);
  });

  testApp('without health the card has the name and whom to call', (
    tester,
    app,
  ) async {
    final server = CardServer(
      app,
      card: emptyCardJson(contacts: [mehmetToCall]),
    );
    await app.open(tester, path: Links.health);
    await tester.settle();
    final l10n = app.l10n;
    const onlyWithHealth = FbBuild.health ? findsOneWidget : findsNothing;
    expect(
      find.text(FbBuild.health ? l10n.healthMine : l10n.healthEmergencyCard),
      findsWidgets,
    );
    expect(find.text('Ayşe'), findsOneWidget);
    expect(find.text('Mehmet'), findsOneWidget);
    expect(find.text(l10n.healthAddPerson), findsOneWidget);
    for (final words in [
      l10n.healthAddBlood,
      l10n.healthAddBirth,
      l10n.healthAddAllergy,
      l10n.healthAddCondition,
      l10n.healthAddNote,
      l10n.healthDisclaimer,
    ]) {
      expect(find.text(words), onlyWithHealth, reason: words);
    }

    // Whether a stranger may read it is asked there as well.
    await tester.tap(find.text(l10n.healthReadable));
    await tester.settle();
    expect(server.puts.single['showOnLockScreen'], isTrue);
  });

  test('links to what is left out lead nowhere', () {
    for (final link in [Links.healthConsent, Links.mood, Links.med('a1')]) {
      expect(Links.isKnown(link), FbBuild.health, reason: link);
    }
    expect(Links.isKnown(Links.health), isTrue);
    expect(Links.isKnown(Links.licence), FbBuild.billing);
  });

  test('without health there are helpers, not caregivers', () {
    FbFormat.prepare();
    expect(
      Role.caregiver.text(FbFormat(FbLanguage.tr).l10n),
      FbBuild.health ? 'Bakıcı' : 'Yardımcı',
    );
  });
}
