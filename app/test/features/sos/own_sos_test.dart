import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../support/app.dart';
import 'sos_samples.dart';

/// The own SOS, on the real pages: from the press to the end.
void main() {
  Future<void> hold(WidgetTester tester, Finder button, {int ms = 2100}) async {
    final finger = await holdDown(tester, button, Duration(milliseconds: ms));
    await finger.up();
    await tester.settle();
  }

  final button = find.byType(FbHoldButton);

  group('The button', () {
    testApp('two seconds start it, a shorter press only explains', (
      tester,
      app,
    ) async {
      await app.open(tester, path: Links.emergency);
      await hold(tester, button, ms: 1600);
      expect(app.phone.alert.calls, isEmpty);
      expect(find.text('Biraz daha uzun bas'), findsOneWidget);

      await hold(tester, button);
      expect(app.phone.alert.calls, ['startSos sos']);
      expect(find.text('Güvendeyim'), findsOneWidget);
      expect(find.text('Acil çağrı 112'), findsOneWidget);
    });

    testApp('works without internet', (tester, app) async {
      app.setOnline(false);
      await app.open(tester, path: Links.emergency);
      await hold(tester, button);
      expect(app.phone.alert.calls, ['startSos sos']);
      expect(find.text('Güvendeyim'), findsOneWidget);
    });

    testApp('one that runs already is shown instead of the button', (
      tester,
      app,
    ) async {
      app.runsSos(kind: SosKind.crash);
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(button, findsNothing);
      expect(find.text('Güvendeyim'), findsOneWidget);
    });
  });

  group('What the page says', () {
    testApp('never more than what is certain', (tester, app) async {
      app.runsSos(
        stage: SosStage.sending,
        since: const Duration(seconds: 1),
        sms: texts(SosSmsState.waiting),
      );
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(find.text('Gönderiliyor'), findsOneWidget);
      expect(find.text('Henüz kimseye ulaşmadı'), findsOneWidget);

      app.runsSos(since: const Duration(seconds: 3));
      await tester.settle();
      expect(find.text('Ailene haber veriliyor'), findsOneWidget);

      app.runsSos(knows: {'mehmet': 'reached'});
      await tester.settle();
      expect(find.text('Ailene ulaştı'), findsOneWidget);

      app.runsSos(knows: {'mehmet': 'seen'});
      await tester.settle();
      expect(find.text('Mehmet gördü'), findsOneWidget);

      app.runsSos(knows: {'mehmet': 'coming', 'nermin': 'seen'});
      await tester.settle();
      expect(find.text('Mehmet geliyor'), findsOneWidget);
    });

    testApp('without internet and text messages everybody can be called', (
      tester,
      app,
    ) async {
      final urls = <String>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        const MethodChannel('plugins.flutter.io/url_launcher'),
        (call) async {
          if (call.method == 'launch') {
            urls.add((call.arguments as Map)['url'] as String);
          }
          return true;
        },
      );
      app
        ..setOnline(false)
        ..runsSos(
          stage: SosStage.sending,
          since: const Duration(seconds: 30),
          sms: texts(SosSmsState.none),
        );
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(find.text('Henüz kimseye ulaşılamadı'), findsOneWidget);
      expect(find.byIcon(FbIcons.check), findsNothing);
      await tester.tap(find.widgetWithText(FbRow, 'Selin'));
      await tester.settle();
      expect(urls.single, contains('00%2009'));
      await tester.tap(find.text('Acil çağrı 112'));
      expect(app.phone.alert.calls, ['dialEmergency']);
    });

    testApp('text messages are news too', (tester, app) async {
      app
        ..setOnline(false)
        ..runsSos(sms: texts(SosSmsState.sent, last: SosSmsState.waiting));
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(find.text('SMS gitti'), findsOneWidget);
      expect(find.text('2 kişiye gitti, 1 kişi sırada'), findsOneWidget);
    });
  });

  group('“Güvendeyim”', () {
    Finder bar() => find.byType(FbHoldBar);

    testApp('has to be held, and asks for the lock of the phone', (
      tester,
      app,
    ) async {
      app.runsSos();
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      await tester.tap(bar());
      await tester.settle();
      expect(app.phone.alert.calls, isEmpty);

      await hold(tester, bar());
      expect(app.phone.alert.calls, ['confirmOwner', 'endSos sos-1 safe']);
      await tester.settle();
      expect(button, findsOneWidget);
      expect(find.text('Yanlışlıkla bastım'), findsOneWidget);

      await tester.tap(find.text('Yanlışlıkla bastım'));
      await tester.settle();
      expect(app.phone.alert.calls.last, 'endSos sos-1 mistake');
    });

    testApp('somebody who cannot open the lock does not end it', (
      tester,
      app,
    ) async {
      app.phone.alert.owner = OwnerCheck.cancelled;
      app.runsSos();
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      await hold(tester, bar());
      expect(app.phone.alert.calls, ['confirmOwner']);
      expect(find.text('Güvendeyim'), findsOneWidget);
      expect(button, findsNothing);
    });

    testApp('a phone without a lock can end it', (tester, app) async {
      app.phone.alert.owner = OwnerCheck.noLock;
      app.runsSos();
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      await hold(tester, bar());
      expect(app.phone.alert.calls, ['confirmOwner', 'endSos sos-1 safe']);
    });
  });

  group('On other pages', () {
    testApp('a red line leads back to it', (tester, app) async {
      app.runsSos();
      await app.open(tester);
      await tester.settle();
      await tester.tap(find.textContaining('SOS açık · '));
      await tester.settle();
      expect(app.path, Links.sos('sos-1'));
      expect(find.text('Güvendeyim'), findsOneWidget);
      expect(find.textContaining('SOS açık · '), findsNothing);
    });

    testApp('a silent one never shows', (tester, app) async {
      app.runsSos(kind: SosKind.silent, knows: {'mehmet': 'seen'});
      await app.open(tester);
      await tester.settle();
      expect(find.textContaining('SOS açık'), findsNothing);
      app.router.go(Links.emergency);
      await tester.settle();
      expect(button, findsOneWidget);
      expect(find.text('Güvendeyim'), findsNothing);
    });
  });

  group('Practice', () {
    testApp('comes first, alarms nobody, and shows how it goes on', (
      tester,
      app,
    ) async {
      await app.settings.set('user.sosTried', 'no');
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(find.text('Önce bir dene'), findsOneWidget);
      await hold(tester, button);
      expect(find.text('Alıştırma'), findsOneWidget);
      await tester.pump(const Duration(seconds: 12));
      await tester.settle();
      expect(find.text('Böyle çalışır'), findsOneWidget);
      expect(find.text('Kimseye haber gitmedi'), findsOneWidget);
      expect(app.phone.alert.calls, isEmpty);
      expect(
        app.server.requests.where((call) => call.method != 'GET'),
        isEmpty,
      );

      await tester.tap(find.text(app.l10n.coreDone));
      await tester.settle();
      expect(find.text('Önce bir dene'), findsNothing);
      await hold(tester, button);
      expect(app.phone.alert.calls, ['startSos sos']);
    });

    testApp('whoever really needs help gets to the button with one tap', (
      tester,
      app,
    ) async {
      await app.settings.set('user.sosTried', 'no');
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      await tester.tap(find.text('Alıştırmayı atla'));
      await tester.settle();
      await hold(tester, button);
      expect(app.phone.alert.calls, ['startSos sos']);
    });

    testApp('nobody who has needed it is asked to practise', (
      tester,
      app,
    ) async {
      await app.settings.set('user.sosTried', 'no');
      app.runsSos();
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(find.text('Güvendeyim'), findsOneWidget);
      app.phone.alert.setSos(null);
      await tester.settle();
      expect(find.text('Önce bir dene'), findsNothing);
      expect(button, findsOneWidget);
    });
  });
}
