import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';

import '../../support/app.dart';
import 'sos_samples.dart';

/// The silent SOS, on the real pages. Whoever the person is afraid of may stand next to
/// them, hold this phone, or be an admin of the family.
void main() {
  const choice = '$familyPath/members/ayse/silent-sos';

  /// The rows of the list that lie in the basket.
  List<String> basket(WidgetTester tester) {
    final list = tester.widget<ListPage>(find.byType(ListPage)).list;
    return [for (final item in list.value!.value.done.reversed) item.text];
  }

  Future<void> holdTitle(WidgetTester tester) async {
    final finger = await holdDown(
      tester,
      find.text('Market').last,
      const Duration(milliseconds: 2200),
    );
    await finger.up();
    await tester.settle();
  }

  Future<void> openEnd(WidgetTester tester, TestApp app) async {
    await app.open(tester, path: Links.sos('sos-1'));
    await tester.settle();
    await holdTitle(tester);
    expect(app.path, '${Links.sos('sos-1')}/end');
  }

  testApp('begins with two seconds, and opens a shopping list', (
    tester,
    app,
  ) async {
    app.choosesSilent();
    await app.open(tester, path: Links.silentSos);
    await tester.settle();
    final finger = await holdDown(
      tester,
      find.byType(FbHoldButton),
      const Duration(milliseconds: 2100),
    );
    await finger.up();
    await tester.settle();
    expect(app.phone.alert.calls, ['startSos silent']);
    expect(find.text('Market'), findsWidgets);
    expect(find.textContaining('SOS'), findsNothing);
    expect(basket(tester), isEmpty);

    // Back leads home, not to the page that says what it is.
    app.router.pop();
    await tester.settle();
    expect(app.path, Links.home);
    expect(find.textContaining('SOS açık'), findsNothing);
  });

  testApp('three rows say how it goes on, whatever somebody does with them', (
    tester,
    app,
  ) async {
    app.runsSos(kind: SosKind.silent, stage: SosStage.sending);
    await app.open(tester, path: Links.sos('sos-1'));
    await tester.settle();
    expect(basket(tester), isEmpty);

    app.runsSos(kind: SosKind.silent);
    await tester.settle();
    expect(basket(tester), ['Süt']);

    app.runsSos(kind: SosKind.silent, knows: {'nermin': 'coming'});
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
    await tester.settle();
    expect(basket(tester), ['Süt', 'Ekmek', 'Yumurta']);
  });

  testApp('the name of the list has to be held for two seconds', (
    tester,
    app,
  ) async {
    app
      ..choosesSilent()
      ..runsSos(kind: SosKind.silent);
    await app.open(tester, path: Links.sos('sos-1'));
    await tester.settle();
    final finger = await holdDown(
      tester,
      find.text('Market').last,
      const Duration(milliseconds: 1500),
    );
    await finger.up();
    await tester.settle();
    expect(app.path, Links.sos('sos-1'));
    await holdTitle(tester);
    expect(app.path, '${Links.sos('sos-1')}/end');
  });

  testApp('with a screen reader the name of the list is held like a row', (
    tester,
    app,
  ) async {
    final semantics = tester.ensureSemantics();
    app
      ..choosesSilent()
      ..runsSos(kind: SosKind.silent);
    await app.open(tester, path: Links.sos('sos-1'));
    await tester.settle();
    final title = tester.getSemantics(find.text('Market').last);
    // It says what every list says, so nobody who listens learns more.
    expect(
      title,
      isSemantics(
        label: 'Market',
        hasLongPressAction: true,
        onLongPressHint: app.l10n.listsRename,
      ),
    );
    title.owner!.performAction(title.id, SemanticsAction.longPress);
    await tester.settle();
    expect(app.path, '${Links.sos('sos-1')}/end');
    semantics.dispose();
  });

  group('The end', () {
    testApp('names whoever was left out and would see the person again', (
      tester,
      app,
    ) async {
      app
        ..choosesSilent(to: ['nermin', 'zeynep', 'can', 'kemal'])
        ..runsSos(kind: SosKind.silent, knows: {'nermin': 'coming'});
      await openEnd(tester, app);
      expect(find.text('Liste bitti mi?').last, findsOneWidget);
      expect(find.text('Nermin geliyor'), findsOneWidget);
      expect(find.byType(FbSwitchRow), findsOneWidget);
      expect(find.text('Mehmet'), findsOneWidget);
    });

    for (final (state, isTold) in [
      (SosSmsState.waiting, false),
      (SosSmsState.none, false),
      (SosSmsState.sent, true),
      // Android has kept it all the same.
      (SosSmsState.failed, true),
    ]) {
      testApp(
        'a text message that is ${state.name} '
        '${isTold ? 'lies on this phone, and she can delete it' : 'left nothing here'}',
        (tester, app) async {
          // Also when there is nobody to switch off.
          app
            ..choosesSilent()
            ..runsSos(kind: SosKind.silent, sms: texts(state));
          await openEnd(tester, app);
          expect(
            find.text(
              'Gönderilen SMS telefonundaki mesajlarda duruyor. '
              'Oradan silebilirsin.',
            ),
            isTold ? findsOneWidget : findsNothing,
          );
        },
      );
    }

    testApp('whoever is switched off is cut off before the end', (
      tester,
      app,
    ) async {
      const share = 'PUT $familyPath/shares/mehmet';
      app
        ..choosesSilent(to: ['nermin', 'zeynep', 'can', 'kemal'])
        ..runsSos(kind: SosKind.silent)
        ..server.on(share, (_) {
          // The SOS must still be on, otherwise he would see her for a moment.
          expect(app.phone.alert.calls, ['confirmOwner']);
          return shareWithJson('mehmet', mine: shareJson('off'));
        });
      await openEnd(tester, app);
      await tester.tap(find.text('Mehmet'));
      await tester.settle();
      await tester.tap(find.text('Bitir'));
      await tester.settle();
      expect(app.server.called(share).single.body, {
        'mode': 'off',
        'temp': null,
      });
      expect(app.phone.alert.calls, ['confirmOwner', 'endSos sos-1 safe']);
      await tester.settle();
      expect(app.path, Links.home);
      // It closes without a word.
      expect(find.byType(SnackBar), findsNothing);
    });

    testApp('when he cannot be cut off, it goes on', (tester, app) async {
      app
        ..choosesSilent(to: ['nermin'])
        ..runsSos(kind: SosKind.silent)
        ..server.on(
          'PUT $familyPath/shares/mehmet',
          (_) => throw const FakeError(500, 'internal'),
        );
      await openEnd(tester, app);
      await tester.tap(find.text('Mehmet'));
      await tester.settle();
      await tester.tap(find.text('Bitir'));
      await tester.settle();
      expect(app.phone.alert.calls, ['confirmOwner']);
      expect(app.path, '${Links.sos('sos-1')}/end');
    });

    testApp('nobody without the lock of the phone can end it', (
      tester,
      app,
    ) async {
      app.phone.alert.owner = OwnerCheck.cancelled;
      app
        ..choosesSilent()
        ..runsSos(kind: SosKind.silent);
      await openEnd(tester, app);
      expect(find.byType(FbSwitchRow), findsNothing);
      await tester.tap(find.text('Bitir'));
      await tester.settle();
      expect(app.phone.alert.calls, ['confirmOwner']);
      expect(app.path, '${Links.sos('sos-1')}/end');
    });

    testApp('it says whose phone is close by and made no sound', (
      tester,
      app,
    ) async {
      app
        ..choosesSilent()
        ..runsSos(
          kind: SosKind.silent,
          near: ['mehmet'],
          unreached: ['mehmet'],
        );
      await openEnd(tester, app);
      const mehmet = 'Mehmet yakınında, haberi sessizce aldı';
      expect(find.text('Henüz kimse görmedi\n$mehmet'), findsOneWidget);
      // Nermin was close by as well, but she has looked at it.
      app.runsSos(
        kind: SosKind.silent,
        knows: {'nermin': 'coming'},
        near: ['mehmet', 'nermin'],
        unreached: ['mehmet'],
      );
      await tester.settle();
      expect(find.text('Nermin geliyor\n$mehmet'), findsOneWidget);
      await tester.pump(const Duration(seconds: 5)); // the list says it, too
      await tester.settle();
    });

    testApp('on a phone that is new here it names nobody who was left out', (
      tester,
      app,
    ) async {
      app
        ..isNewHere()
        ..runsSos(
          kind: SosKind.silent,
          knows: {'nermin': 'coming', 'zeynep': 'seen'},
          near: ['mehmet'],
        );
      await openEnd(tester, app);
      expect(find.text('Nermin geliyor'), findsOneWidget);
      expect(find.textContaining('Zeynep'), findsNothing);
      expect(find.byType(FbSwitchRow), findsNothing);
      expect(app.server.called('GET $choice'), isEmpty);
      await tester.tap(find.text('Bitir'));
      await tester.settle();
      expect(app.phone.alert.calls, ['confirmOwner', 'endSos sos-1 safe']);
      // The list behind it goes on saying who has answered.
      await tester.pump(const Duration(seconds: 2));
    });

    testApp('without internet it names everybody who may not know', (
      tester,
      app,
    ) async {
      app
        ..choosesSilent(to: ['nermin'])
        ..runsSos(kind: SosKind.silent, knows: {'nermin': 'reached'});
      await app.open(tester, path: Links.sos('sos-1'));
      await tester.settle();
      app.setOnline(false);
      await holdTitle(tester);
      await tester.pump(const Duration(seconds: 5));
      await tester.settle();
      expect(find.text('Mehmet'), findsOneWidget);
      expect(find.text('Nermin'), findsNothing);
    });
  });

  group('Who gets it', () {
    testApp('stays closed to whoever cannot open the lock', (
      tester,
      app,
    ) async {
      app.phone.alert.owner = OwnerCheck.cancelled;
      app.choosesSilent();
      await app.open(tester, path: Links.silentSos);
      await tester.settle();
      await tester.tap(find.text('Kime gider'));
      await tester.settle();
      expect(app.path, Links.silentSos);
      expect(app.phone.alert.calls, ['confirmOwner']);
      expect(find.text('Sessiz SOS kime gider?'), findsNothing);
    });

    testApp('leaving out a person sends the others, by name', (
      tester,
      app,
    ) async {
      app.choosesSilent();
      await app.open(tester, path: Links.silentSosPeople);
      await tester.settle();
      expect(
        find.textContaining('SMS gönderirse bu SMS mesajlarında görünür'),
        findsOneWidget,
      );
      await tester.tap(find.text('Mehmet'));
      await tester.settle();
      final body = app.server.called('PUT $choice').single.body! as Json;
      expect(body.strings('to').toSet(), {'zeynep', 'can', 'nermin', 'kemal'});
      expect(body['contacts'], 'all');
    });

    testApp('somebody always stays', (tester, app) async {
      app.choosesSilent(to: ['nermin'], contacts: <String>[]);
      await app.open(tester, path: Links.silentSosPeople);
      await tester.settle();
      await tester.tap(find.text('Nermin'));
      await tester.settle();
      expect(app.server.called('PUT $choice'), isEmpty);
      expect(
        find.text('En az bir kişi seç. Yoksa sessiz SOS kimseye ulaşmaz.'),
        findsOneWidget,
      );
    });

    testApp('whoever has left is asked about before the choice changes', (
      tester,
      app,
    ) async {
      app.choosesSilent(to: ['nermin', 'kemal'], gone: ['Elif']);
      await app.open(tester, path: Links.silentSosPeople);
      await tester.settle();
      expect(find.text('Artık ailede değil, SMS alır'), findsOneWidget);
      await tester.tap(find.text('Kemal'));
      await tester.settle();
      expect(app.server.called('PUT $choice'), isEmpty);
      expect(find.text('Elif artık SMS almaz.'), findsOneWidget);
      await tester.tap(find.text('Değiştir'));
      await tester.settle();
      expect(app.server.called('PUT $choice'), hasLength(1));
      expect(find.text('Artık ailede değil, SMS alır'), findsNothing);
    });

    // Whoever reads her mails can sign in as her, and knows the lock of their own phone.
    testApp('says on a phone that is new here only when it opens', (
      tester,
      app,
    ) async {
      app.isNewHere();
      await app.open(tester, path: Links.silentSosPeople);
      await tester.settle();
      expect(find.text('Bu liste 3 Ocak tarihinde açılır'), findsOneWidget);
      expect(find.byType(FbSwitchRow), findsNothing);
      expect(find.text('Bütün aile'), findsNothing);
      expect(app.server.called('GET $choice'), isEmpty);
      // The page before it knows nothing either.
      app.router.go(Links.silentSos);
      await tester.settle();
      expect(app.server.called('GET $choice'), isEmpty);
      expect(find.text('Kime gider'), findsOneWidget);
    });

    testApp('says it without internet too, and after a new start', (
      tester,
      app,
    ) async {
      await app.settings.set('user.silentSosFrom', '2027-01-03T09:00:00.000Z');
      app.setOnline(false);
      await app.open(tester, path: Links.silentSosPeople);
      await tester.settle();
      expect(find.text('Bu liste 3 Ocak tarihinde açılır'), findsOneWidget);
    });

    testApp('the page before it never says what was chosen', (
      tester,
      app,
    ) async {
      app.choosesSilent(to: ['nermin'], contacts: ['selin']);
      await app.open(tester, path: Links.silentSos);
      await tester.settle();
      final row = tester.widget<FbRow>(
        find.widgetWithText(FbRow, 'Kime gider'),
      );
      expect(row.subtitle, null);
      expect(row.value, null);
      expect(find.textContaining('Nermin'), findsNothing);
      expect(find.textContaining('Seçtiklerim'), findsNothing);
    });
  });
}
