import 'package:fambrella/features/sos/ui/rest_screen.dart' show silentPath;

import '../../support/app.dart';
import 'sos_samples.dart';

/// Emergencies after the licence has ended. As a rule they go on working; the owner can
/// also close them, and then nothing may look as if somebody came.
void main() {
  final button = find.byType(FbHoldButton);

  Future<void> hold(WidgetTester tester, Finder finder) async {
    final finger = await holdDown(
      tester,
      finder,
      const Duration(milliseconds: 2100),
    );
    await finger.up();
    await tester.settle();
  }

  group('With the alarms open', () {
    testApp('the big button sends a real SOS', (tester, app) async {
      app.losesLicence();
      await app.settings.set('user.sosTried', 'no');
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(find.text('Alıştırma yap'), findsNothing);
      await hold(tester, button);
      expect(app.phone.alert.calls, ['startSos sos']);
      expect(find.byType(RunningDisc), findsOneWidget);
    });

    testApp('its strip leads back from the page that sells', (
      tester,
      app,
    ) async {
      app
        ..losesLicence()
        ..runsSos();
      await app.open(tester, leadsTo: Links.licence);
      await tester.tap(find.textContaining('SOS açık'));
      await tester.settle();
      expect(app.path, Links.sos('sos-1'));
      expect(find.byType(RunningDisc), findsOneWidget);
    });

    testApp('a silent one begins, looks like a list, and can be ended', (
      tester,
      app,
    ) async {
      app
        ..losesLicence()
        ..choosesSilent();
      await app.open(tester, path: silentPath);
      await tester.settle();
      await hold(tester, button);
      expect(app.phone.alert.calls, ['startSos silent']);
      final list = app.path;
      expect(find.text('Market'), findsWidgets);
      expect(find.textContaining('SOS'), findsNothing);

      app.router.pop();
      await tester.settle();
      expect(app.path, Links.licence);
      expect(find.textContaining('SOS açık'), findsNothing);

      app.router.go(list);
      await tester.settle();
      await hold(tester, find.text('Market').last);
      expect(app.path, '$list/end');
      await tester.tap(find.text('Bitir'));
      await tester.settle();
      expect(app.phone.alert.calls.last, endsWith(' safe'));
      expect(app.path, Links.licence);
    });

    testApp('nobody is taken away from a silent one when it ends', (
      tester,
      app,
    ) async {
      app
        ..choosesSilent()
        ..runsSos(kind: SosKind.silent);
      await app.open(tester, path: Links.sos('sos-1'));
      await tester.settle();
      app.losesLicence();
      app.server.emit('licence.changed', endedLicenceJson());
      await tester.settle();
      expect(app.read(stageProvider), AppStage.closed);
      expect(app.path, Links.sos('sos-1'));
      expect(find.text('Market'), findsWidgets);
      expect(find.textContaining('Fambrella'), findsNothing);

      app.router.pop();
      await tester.settle();
      expect(app.path, Links.licence);
    });

    testApp('whoever opens the app sees that somebody else needs help', (
      tester,
      app,
    ) async {
      app
        ..losesLicence()
        ..knowsOf([sosJson()]);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(find.text('Zeynep yardım istiyor'));
      await tester.settle();
      expect(app.path, Links.sos('sos-zeynep'));
      await tester.tap(find.text('Geliyorum'));
      await tester.settle();
      expect(
        app.server.called('POST $familyPath/sos/sos-zeynep/respond').last.body,
        {'state': 'coming'},
      );
    });
  });

  group('With the alarms closed', () {
    for (final path in [
      Links.emergency,
      silentPath,
      Links.sosPractice,
      Links.silentSosPeople,
      Links.crashDrill,
    ]) {
      testApp('$path promises nobody, and calls the emergency number', (
        tester,
        app,
      ) async {
        app.losesLicence(alarms: false);
        await app.open(tester, path: path);
        await tester.settle();
        expect(button, findsNothing);
        expect(
          find.text('SOS çalışmaz. Acil durumda 112 numarasını ara'),
          findsOneWidget,
        );
        await tester.tap(find.text('112'));
        await tester.settle();
        expect(app.phone.alert.calls, ['dialEmergency']);
      });
    }

    testApp('it leads to the page that opens everything again', (
      tester,
      app,
    ) async {
      app.losesLicence(alarms: false);
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      await tester.tap(find.text('Yeniden aç'));
      await tester.settle();
      expect(app.path, Links.licence);
    });

    testApp('paid on another phone: the real button is back at once', (
      tester,
      app,
    ) async {
      app
        ..losesLicence(alarms: false)
        ..server.answer('GET /me/licence', paidLicenceJson());
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      await hold(tester, button);
      expect(app.phone.alert.calls, ['startSos sos']);
    });

    testApp('an SOS from before goes on until it is ended', (
      tester,
      app,
    ) async {
      app
        ..losesLicence(alarms: false)
        ..runsSos(knows: {'mehmet': 'coming'});
      await app.open(tester, leadsTo: Links.licence);
      await tester.tap(find.textContaining('SOS açık'));
      await tester.settle();
      expect(find.byType(RunningDisc), findsOneWidget);
      await hold(tester, find.byType(FbHoldBar));
      expect(app.phone.alert.calls.last, 'endSos sos-1 safe');

      app.router.go(Links.emergency);
      await tester.settle();
      expect(find.text('112'), findsOneWidget);
      expect(button, findsNothing);
    });

    testApp('a silent one from before can become loud, and be ended', (
      tester,
      app,
    ) async {
      app
        ..losesLicence(alarms: false)
        ..choosesSilent()
        ..runsSos(kind: SosKind.silent);
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(button, findsOneWidget);

      app.router.go(Links.sos('sos-1'));
      await tester.settle();
      await hold(tester, find.text('Market').last);
      expect(app.path, '${Links.sos('sos-1')}/end');
    });
  });

  testApp('with the big buttons somebody else in danger stands on top', (
    tester,
    app,
  ) async {
    app
      ..knowsOf([sosJson()])
      ..server.answer(
        'GET $familyPath',
        familyJson(
          change: {
            'ayse': {'simpleMode': true},
          },
        ),
      );
    await app.open(tester);
    await tester.settle();
    expect(app.path, Links.simple);
    await tester.tap(find.text('Zeynep yardım istiyor'));
    await tester.settle();
    expect(app.path, Links.sos('sos-zeynep'));
  });
}
