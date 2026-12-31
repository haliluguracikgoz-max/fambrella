import 'package:fambrella/features/sos/data/own_sos.dart';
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
  final safe = find.byType(FbHoldBar);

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
      expect(safe, findsOneWidget);
      expect(find.text('Acil çağrı 112'), findsOneWidget);
    });

    for (final look in const [Look.tr, Look.trLarge]) {
      testApp('nothing moves away under the finger, $look', look: look, (
        tester,
        app,
      ) async {
        await app.open(tester, path: Links.emergency);
        await tester.settle();
        final before = tester.getRect(button);
        await hold(tester, button);
        final after = tester.getRect(find.byType(RunningDisc));
        expect((after.center - before.center).distance, lessThan(1));
      });
    }

    testApp(
      'at the largest letters the time and both buttons stay whole',
      (tester, app) async {
        app.runsSos(knows: {'mehmet': 'coming'});
        await app.open(tester, path: Links.emergency);
        await tester.settle();
        expect(
          tester.getRect(find.byType(RunningDisc)).bottom,
          lessThan(tester.getRect(find.text('Acil çağrı 112')).top),
        );
        expect(tester.getRect(safe).bottom, lessThan(Look.trHuge.size.height));
      },
      look: Look.trHuge,
    );

    testApp('promises nobody while nobody else is there', (tester, app) async {
      app.isAlone();
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(
        find.text('Haber alacak kimse yok. Acil durumda 112 numarasını ara.'),
        findsOneWidget,
      );
      await hold(tester, button);
      expect(app.phone.alert.calls, ['startSos sos']);
    });

    testApp('says so when only text messages go out, and only if they can', (
      tester,
      app,
    ) async {
      app
        ..isAlone()
        ..choosesSilent();
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(
        find.text('2 acil durum kişine SMS gider, 112 aranmaz'),
        findsOneWidget,
      );
      app.phone.core.setGuard(Guard.sms, GuardState.missing);
      await tester.settle();
      expect(
        find.text('Haber alacak kimse yok. Acil durumda 112 numarasını ara.'),
        findsOneWidget,
      );
    });

    testApp('works without internet', (tester, app) async {
      app.setOnline(false);
      await app.open(tester, path: Links.emergency);
      await hold(tester, button);
      expect(app.phone.alert.calls, ['startSos sos']);
      expect(safe, findsOneWidget);
    });

    testApp('one that runs already is shown instead of the button', (
      tester,
      app,
    ) async {
      app.runsSos(kind: SosKind.crash);
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(button, findsNothing);
      expect(safe, findsOneWidget);
    });
  });

  group('What the page says', () {
    testApp('who is coming, and since when if that is not new', (
      tester,
      app,
    ) async {
      const since = Duration(minutes: 20);
      void hears(Duration comingAgo) => app
        ..runsSos(since: since, knows: {'mehmet': 'coming'})
        ..knowsOf([
          sosJson(
            id: 'sos-1',
            who: 'ayse',
            since: since,
            knows: {'mehmet': 'coming'},
            comingAgo: comingAgo,
          ),
        ]);
      hears(const Duration(minutes: 12));
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(find.text('Mehmet geliyor'), findsOneWidget);
      expect(find.textContaining('12 dk önce yola çıktı'), findsOneWidget);

      hears(const Duration(seconds: 20));
      app.server.emit('sos.changed', {'id': 'sos-1', 'memberId': 'ayse'});
      await tester.settle();
      expect(find.text('Mehmet geliyor'), findsOneWidget);
      expect(find.textContaining('yola çıktı'), findsNothing);
    });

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

      // One is not the family.
      app.runsSos(
        since: const Duration(seconds: 4),
        knows: {'mehmet': 'reached'},
      );
      await tester.settle();
      expect(find.text('Mehmet: telefonu çalıyor'), findsOneWidget);
      expect(find.text('Yanıt bekleniyor'), findsOneWidget);
      // Whoever nobody has spoken of yet is not accused of anything.
      expect(find.textContaining('ulaşılamadı'), findsNothing);

      app.runsSos(knows: {'mehmet': 'reached', 'nermin': 'reached'});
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
    testApp('has to be held, and asks for the lock of the phone', (
      tester,
      app,
    ) async {
      app.runsSos();
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      await tester.tap(safe);
      await tester.settle();
      expect(app.phone.alert.calls, isEmpty);

      await hold(tester, safe);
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
      await hold(tester, safe);
      expect(app.phone.alert.calls, ['confirmOwner']);
      expect(safe, findsOneWidget);
      expect(button, findsNothing);
    });

    testApp('a phone without a lock can end it', (tester, app) async {
      app.phone.alert.owner = OwnerCheck.noLock;
      app.runsSos();
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      await hold(tester, safe);
      expect(app.phone.alert.calls, ['confirmOwner', 'endSos sos-1 safe']);
    });
  });

  group('While it runs', () {
    testApp('the page has the whole screen, which stays on', (
      tester,
      app,
    ) async {
      await app.open(tester, path: Links.emergency);
      await tester.settle();
      expect(find.byType(FbTabBar), findsOneWidget);
      await hold(tester, button);
      expect(app.path, Links.emergency);
      expect(find.byType(FbTabBar), findsNothing);
      expect(app.phone.core.isScreenKeptOn, isTrue);

      await tester.binding.handlePopRoute();
      await tester.settle();
      expect(app.path, Links.home);
      expect(app.phone.core.isScreenKeptOn, isFalse);
      expect(find.textContaining('SOS açık · '), findsOneWidget);
    });

    testApp('a red line leads back to it', (tester, app) async {
      app.runsSos();
      await app.open(tester);
      await tester.settle();
      await tester.tap(find.textContaining('SOS açık · '));
      await tester.settle();
      expect(app.path, Links.sos('sos-1'));
      expect(safe, findsOneWidget);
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
      expect(safe, findsNothing);
    });
  });

  group('Practice', () {
    final offer = find.text('Alıştırma yap');

    /// Somebody who has never held the button, not even to try it.
    Future<void> openFirstTime(WidgetTester tester, TestApp app) async {
      await app.settings.set('user.sosTried', 'no');
      await app.open(tester, path: Links.emergency);
      await tester.settle();
    }

    testApp('the very first touch on the tab sends a real SOS', (
      tester,
      app,
    ) async {
      await openFirstTime(tester, app);
      await hold(tester, button);
      expect(app.phone.alert.calls, ['startSos sos']);
      expect(safe, findsOneWidget);
    });

    testApp('waits in a quiet row, and the button stands as it always does', (
      tester,
      app,
    ) async {
      await openFirstTime(tester, app);
      expect(offer, findsOneWidget);
      expect(find.text('Kimseye haber gitmez'), findsOneWidget);
      final first = tester.getRect(button);

      // Tried on another way: the row stays for as long as the tab is open.
      app.read(hasTriedSosProvider.notifier).done();
      await tester.settle();
      expect(offer, findsOneWidget);

      app.router.go(Links.home);
      await tester.settle();
      app.router.go(Links.emergency);
      await tester.settle();
      expect(offer, findsNothing);
      expect(tester.getRect(button), first);
    });

    testApp('alarms nobody, shows how it goes on, and leads back', (
      tester,
      app,
    ) async {
      await openFirstTime(tester, app);
      await tester.tap(offer);
      await tester.settle();
      expect(app.path, Links.sosPractice);
      expect(find.text('Alıştırma'), findsOneWidget);
      await hold(tester, button.last);
      await tester.pump(const Duration(seconds: 12));
      await tester.settle();
      expect(find.text('Böyle çalışır'), findsOneWidget);
      expect(find.text('Kimseye haber gitmedi'), findsOneWidget);
      // What she will read on the day on which somebody else asks in silence.
      expect(find.textContaining('“Yeni bir mesajın var”'), findsOneWidget);
      expect(app.phone.alert.calls, isEmpty);
      expect(
        app.server.requests.where((call) => call.method != 'GET'),
        isEmpty,
      );

      await tester.tap(find.text(app.l10n.coreDone));
      await tester.settle();
      expect(app.path, Links.emergency);
      // Nothing has moved while the real button is about to be held.
      expect(offer, findsOneWidget);
      await hold(tester, button);
      expect(app.phone.alert.calls, ['startSos sos']);
    });

    testApp('whoever needs help in the middle of it is at the button at once', (
      tester,
      app,
    ) async {
      await openFirstTime(tester, app);
      await tester.tap(offer);
      await tester.settle();
      await hold(tester, button.last);
      await tester.tap(find.text('Gerçekten yardım lazım'));
      await tester.settle();
      expect(app.path, Links.emergency);
      await hold(tester, button);
      expect(app.phone.alert.calls, ['startSos sos']);
    });

    testApp('nobody who has needed it is asked to practise', (
      tester,
      app,
    ) async {
      app.runsSos();
      await openFirstTime(tester, app);
      expect(safe, findsOneWidget);
      app.phone.alert.setSos(null);
      await tester.settle();
      expect(button, findsOneWidget);
      expect(offer, findsNothing);
    });
  });
}
