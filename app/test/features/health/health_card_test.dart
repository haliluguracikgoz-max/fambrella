import 'dart:async';

import 'package:fambrella/features/health/health_links.dart';
import 'package:flutter/material.dart' show TextField;

import '../../support/app.dart';
import 'health_samples.dart';

void main() {
  Future<void> tap(WidgetTester tester, String words) async {
    final what = find.text(words).hitTestable();
    if (what.evaluate().isEmpty) {
      await tester.ensureVisible(find.text(words));
      await tester.settle();
    }
    await tester.tap(find.text(words));
    await tester.settle();
  }

  Future<CardServer> openMine(
    WidgetTester tester,
    TestApp app, {
    Json? card,
  }) async {
    final server = CardServer(app, card: card);
    await app.open(tester, path: Links.health);
    await tester.settle();
    return server;
  }

  Future<CardServer> openOf(
    WidgetTester tester,
    TestApp app,
    String of, {
    String me = 'ayse',
    Json? card,
  }) async {
    final server = CardServer(app, me: me, of: of, card: card);
    await app.open(tester, path: HealthLinks.of(of));
    await tester.settle();
    return server;
  }

  Finder field() => find.byType(TextField);

  group('one’s own card', () {
    testApp('reads as it does on the locked phone', (tester, app) async {
      await openMine(tester, app);
      final l10n = app.l10n;
      expect(find.text(l10n.healthMine), findsWidgets);
      for (final words in [
        l10n.healthReadableWhy,
        l10n.healthReadableAlone,
        'Ayşe',
        l10n.healthYears(n: 41),
        'A Rh+',
        'Arı sokması',
        'Astım',
        'Antibiyotik, Magnezyum',
        'Spreyim çantamın ön cebinde',
        'Mehmet',
        '+90 555 000 00 02',
        'Selin',
        'Kardeşi',
        l10n.healthDisclaimer,
      ]) {
        expect(find.text(words), findsOneWidget, reason: words);
      }
    });

    testApp('an empty one offers every line, and nothing to share', (
      tester,
      app,
    ) async {
      await openMine(tester, app, card: emptyCardJson(contacts: const []));
      final l10n = app.l10n;
      for (final words in [
        l10n.healthAddBlood,
        l10n.healthAddBirth,
        l10n.healthAddAllergy,
        l10n.healthAddCondition,
        l10n.healthAddNote,
        l10n.healthAddPerson,
      ]) {
        expect(find.text(words), findsOneWidget, reason: words);
      }
      expect(find.byIcon(FbIcons.shareNetwork), findsNothing);
      expect(find.text(l10n.healthNothing), findsNothing);
    });

    testApp('the switch says what it means', (tester, app) async {
      final server = await openMine(tester, app);
      await tap(tester, app.l10n.healthReadable);
      expect(find.text(app.l10n.healthPrivate), findsOneWidget);
      expect(find.text(app.l10n.healthReadableAlone), findsNothing);
      expect(server.puts.single['showOnLockScreen'], isFalse);
      // The whole card is sent, so everything else has to be in it.
      expect(server.puts.single['allergies'], ['Arı sokması']);
      expect(server.puts.single['birthDate'], '1985-06-12');
      await tap(tester, app.l10n.healthReadable);
      expect(server.puts.last['showOnLockScreen'], isTrue);
    });

    testApp('without internet the switch goes back and says why', (
      tester,
      app,
    ) async {
      final server = await openMine(tester, app);
      app.setOnline(false);
      await tap(tester, app.l10n.healthReadable);
      expect(find.text(app.l10n.healthReadableWhy), findsOneWidget);
      expect(find.text(app.l10n.coreOfflineTitle), findsOneWidget);
      expect(server.puts, isEmpty);
    });

    testApp('it is still there without internet', (tester, app) async {
      await openMine(tester, app);
      app.router.go(Links.home);
      app.setOnline(false);
      await tester.settle();
      unawaited(app.router.push(Links.health));
      await tester.settle();
      expect(find.text('A Rh+'), findsOneWidget);
    });
  });

  group('the sheets', () {
    testApp('no blood group is stored by a single tap', (tester, app) async {
      final server = await openMine(
        tester,
        app,
        card: emptyCardJson(contacts: const []),
      );
      await tap(tester, app.l10n.healthAddBlood);
      await tap(tester, app.l10n.coreSave);
      expect(server.puts, isEmpty, reason: 'nothing is chosen yet');
      await tap(tester, '0 Rh\u2212');
      expect(server.puts, isEmpty);
      await tap(tester, app.l10n.coreSave);
      expect(server.puts.single['bloodType'], '0-');
      expect(find.byType(FbSheet), findsNothing);
      expect(find.text('0 Rh\u2212'), findsOneWidget);
    });

    testApp('a wrong blood group can be taken away', (tester, app) async {
      final server = await openMine(tester, app);
      await tap(tester, 'A Rh+');
      await tap(tester, app.l10n.healthBloodUnknown);
      await tap(tester, app.l10n.coreSave);
      expect(server.puts.single['bloodType'], isNull);
      expect(find.text(app.l10n.healthAddBlood), findsOneWidget);
    });

    testApp('a date of birth is one only when somebody turned a wheel', (
      tester,
      app,
    ) async {
      final server = await openMine(
        tester,
        app,
        card: emptyCardJson(contacts: const []),
      );
      await tap(tester, app.l10n.healthAddBirth);
      await tap(tester, app.l10n.coreSave);
      expect(server.puts, isEmpty);
      final wheels = find.byType(FbWheel);
      // Down by one line is one further.
      await tester.drag(wheels.at(1), const Offset(0, -44));
      await tester.pumpAndSettle();
      await tap(tester, app.l10n.coreSave);
      final born = server.puts.single['birthDate']! as String;
      expect(born, startsWith('1984-'));
      expect(born, endsWith('-01'));
      expect(born, isNot('1984-01-01'));
    });

    testApp('a date of birth can be removed', (tester, app) async {
      final server = await openMine(tester, app);
      await tap(tester, app.l10n.healthYears(n: 41));
      expect(
        find.text(
          app.l10n.healthBorn(
            date: '12 Haziran 1985',
            age: app.l10n.healthYears(n: 41),
          ),
        ),
        findsOneWidget,
      );
      await tap(tester, app.l10n.healthRemove);
      expect(server.puts.single['birthDate'], isNull);
      expect(find.text(app.l10n.healthAddBirth), findsOneWidget);
    });

    testApp('allergies are one in each line', (tester, app) async {
      final server = await openMine(tester, app);
      await tap(tester, 'Arı sokması');
      await tester.enterText(field(), 'Arı sokması\n\n  Penisilin \n');
      await tap(tester, app.l10n.coreSave);
      expect(server.puts.single['allergies'], ['Arı sokması', 'Penisilin']);
      expect(find.text('Arı sokması, Penisilin'), findsOneWidget);
      expect(find.text(app.l10n.healthAllergy(n: 2)), findsOneWidget);
    });

    testApp('what somebody else adds at the same time is not lost', (
      tester,
      app,
    ) async {
      final server = await openMine(tester, app);
      await tap(tester, 'Arı sokması');
      await tester.enterText(field(), 'Penisilin');
      server.card = {
        ...server.card,
        'bloodType': 'B+',
        'allergies': ['Arı sokması', 'Fıstık'],
      };
      await tap(tester, app.l10n.coreSave);
      expect(server.puts.single['allergies'], ['Penisilin', 'Fıstık']);
      expect(server.puts.single['bloodType'], 'B+');
    });

    testApp('no line is longer than the server takes', (tester, app) async {
      final server = await openMine(tester, app);
      await tap(tester, 'Astım');
      await tester.enterText(field(), 'a' * 130);
      await tap(tester, app.l10n.coreSave);
      expect(server.puts.single['conditions'], ['a' * 120]);
    });

    testApp('an emptied note is gone', (tester, app) async {
      final server = await openMine(tester, app);
      await tap(tester, 'Spreyim çantamın ön cebinde');
      await tester.enterText(field(), '  ');
      await tap(tester, app.l10n.coreSave);
      expect(server.puts.single['notes'], isNull);
      expect(find.text(app.l10n.healthAddNote), findsOneWidget);
    });

    testApp('the medicines can stay off the card', (tester, app) async {
      final server = await openMine(tester, app);
      await tap(tester, 'Antibiyotik, Magnezyum');
      await tap(tester, app.l10n.healthMedicinesShow);
      await tap(tester, app.l10n.coreSave);
      expect(server.puts.single['includeMeds'], isFalse);
      expect(find.text('Antibiyotik, Magnezyum'), findsNothing);
      expect(find.text(app.l10n.healthMedicinesHidden), findsOneWidget);
    });

    testApp('without internet the words stay in the field', (
      tester,
      app,
    ) async {
      final server = await openMine(tester, app);
      await tap(tester, 'Astım');
      await tester.enterText(field(), 'Migren');
      app.setOnline(false);
      await tap(tester, app.l10n.coreSave);
      expect(find.text(app.l10n.coreOfflineTitle), findsOneWidget);
      expect(find.text('Migren'), findsOneWidget);
      app.setOnline(true);
      await tap(tester, app.l10n.coreSave);
      expect(server.puts.single['conditions'], ['Migren']);
      expect(find.byType(FbSheet), findsNothing);
    });
  });

  group('whom to call', () {
    testApp('a chosen one can be changed, a close contact has a page', (
      tester,
      app,
    ) async {
      await openMine(tester, app);
      await tap(tester, 'Selin');
      expect(find.byType(FbSheet), findsOneWidget);
      expect(find.text('+90 555 000 00 08'), findsWidgets);
      await tester.tapAt(const Offset(180, 40));
      await tester.settle();
      await tap(tester, 'Mehmet');
      expect(app.path, Links.person('mehmet'));
    });

    testApp('three chosen ones are all there is room for', (tester, app) async {
      await openMine(
        tester,
        app,
        card: {
          ...fullCardJson(),
          'contacts': [
            for (final i in [1, 2, 3])
              contactJson('Kişi $i', '+9055500000 0$i', id: '$i'),
          ],
        },
      );
      expect(find.text('Kişi 3'), findsOneWidget);
      expect(find.text(app.l10n.healthAddPerson), findsNothing);
    });
  });

  group('somebody else’s card', () {
    testApp('an admin fills it in, but the switch is the person’s', (
      tester,
      app,
    ) async {
      final server = await openOf(tester, app, 'nermin');
      expect(find.text(app.l10n.healthTitle), findsWidgets);
      final why = app.l10n.healthOnlyThey(name: 'Nermin');
      expect(find.text(why), findsOneWidget);
      expect(find.text(app.l10n.healthReadableAlone), findsNothing);
      await tap(tester, app.l10n.healthReadable);
      expect(server.puts, isEmpty);

      await tap(tester, 'Astım');
      await tester.enterText(field(), 'Tansiyon');
      await tap(tester, app.l10n.coreSave);
      expect(server.puts.single['conditions'], ['Tansiyon']);

      // Whether medicines stand there is up to her as well.
      await tap(tester, 'Antibiyotik, Magnezyum');
      expect(find.byType(FbSheet), findsNothing);
    });

    testApp('before the person agrees it says that nobody else sees it', (
      tester,
      app,
    ) async {
      await openOf(
        tester,
        app,
        'nermin',
        card: {...fullCardJson(), 'waiting': true},
      );
      expect(find.text(app.l10n.healthWaiting(name: 'Nermin')), findsOneWidget);
      expect(find.byIcon(FbIcons.shareNetwork), findsNothing);
    });

    testApp('a caregiver reads it and changes nothing', (tester, app) async {
      app.server.answer(
        'GET $familyPath',
        familyJson(me: 'elif', who: [...everybody, 'elif']),
      );
      await openOf(
        tester,
        app,
        'zeynep',
        me: 'elif',
        card: {...fullCardJson(), 'conditions': <String>[], 'notes': null},
      );
      expect(find.text('Arı sokması'), findsOneWidget);
      expect(find.text(app.l10n.healthAddCondition), findsNothing);
      expect(find.text(app.l10n.healthAddNote), findsNothing);
      await tap(tester, 'Arı sokması');
      await tap(tester, 'A Rh+');
      expect(find.byType(FbSheet), findsNothing);
    }, me: 'elif');

    testApp('a caregiver finds an empty one', (tester, app) async {
      app.server.answer(
        'GET $familyPath',
        familyJson(me: 'elif', who: [...everybody, 'elif']),
      );
      await openOf(tester, app, 'zeynep', me: 'elif', card: emptyCardJson());
      expect(find.text(app.l10n.healthNothing), findsOneWidget);
    }, me: 'elif');

    testApp('nobody else gets there, and nothing is asked for', (
      tester,
      app,
    ) async {
      final server = await openOf(tester, app, 'nermin', me: 'zeynep');
      expect(find.byType(FbGone), findsOneWidget);
      expect(app.server.called('GET ${server.path}'), isEmpty);
    }, me: 'zeynep');
  });
}
