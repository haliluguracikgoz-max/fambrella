import 'dart:async';

import 'package:fambrella/domain/session/legal.dart';
import 'package:fambrella/features/licence/data/purchase.dart';
import 'package:fambrella/features/licence/data/shop.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';
import 'licence_samples.dart';

void main() {
  const refresh = 'POST /me/licence/refresh';
  Finder button(String words) => find.widgetWithText(FbButton, words);
  bool isOn(WidgetTester tester, String words) =>
      tester.widget<FbButton>(button(words)).onPressed != null;

  List<Uri> watchOutside(TestApp app) {
    final opened = <Uri>[];
    app.replace.add(
      openOutsideProvider.overrideWithValue((uri) async {
        opened.add(uri);
        return true;
      }),
    );
    return opened;
  }

  group('during the free days', () {
    testApp('it says until when, what it costs and that it renews', (
      tester,
      app,
    ) async {
      FakeShop(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      expect(find.text('Ücretsiz, son gün 5 Ocak'), findsOneWidget);
      expect(find.text('Yıllık abonelik'), findsOneWidget);
      expect(find.text('₺249,99'), findsOneWidget);
      expect(find.textContaining('ayse@example.com için'), findsOneWidget);
      expect(find.textContaining('Yılın bugün başlar.'), findsOneWidget);
      expect(find.textContaining('her yıl yenilenir'), findsOneWidget);
      expect(find.textContaining('kendi aboneliği'), findsOneWidget);

      await tester.tap(find.byTooltip(app.l10n.coreClose));
      await tester.settle();
      expect(app.path, Links.home);
    });

    testApp('buys for the licence, and says it when the server knows', (
      tester,
      app,
    ) async {
      final shop = FakeShop(app);
      app.server.answer(refresh, paidLicenceJson());
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(button('Abone ol'));
      await tester.settle();
      expect(shop.calls, contains(('buy', licenceId)));
      expect(find.text('Aboneliğin açık'), findsOneWidget);
      expect(find.text('30 Aralık 2027 günü yenilenir'), findsOneWidget);
      expect(app.read(purchaseProvider), isNull);

      await tester.tap(button(app.l10n.coreDone));
      await tester.settle();
      expect(app.path, Links.home);
    });

    testApp('closing the window of the store is no mistake', (
      tester,
      app,
    ) async {
      final shop = FakeShop(app)..bought = Checkout.cancelled;
      await app.open(tester, path: Links.licence);
      await tester.settle();
      final before = [
        for (final text in tester.widgetList<Text>(find.byType(Text)))
          text.data ?? text.textSpan!.toPlainText(),
      ];
      await tester.tap(button('Abone ol'));
      await tester.settle();
      expect(shop.calls, contains(('buy', licenceId)));
      expect([
        for (final text in tester.widgetList<Text>(find.byType(Text)))
          text.data ?? text.textSpan!.toPlainText(),
      ], before);
      expect(app.server.called(refresh), isEmpty);
    });

    testApp('both texts of the law are one tap away', (tester, app) async {
      FakeShop(app);
      final opened = <LegalPage>[];
      app.replace.add(
        openLegalPageProvider.overrideWithValue((page) async {
          opened.add(page);
        }),
      );
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(find.text('Koşullar'));
      await tester.tap(find.text('Gizlilik'));
      expect(opened, [LegalPage.terms, LegalPage.privacy]);
    });
  });

  group('the store', () {
    testApp('while it thinks nothing can be bought, and nothing jumps', (
      tester,
      app,
    ) async {
      final shop = FakeShop(app)..holds = Completer();
      await app.open(tester, path: Links.licence);
      await tester.settle();
      expect(isOn(tester, 'Abone ol'), isFalse);
      expect(find.textContaining('₺'), findsNothing);
      final before = tester.getRect(button('Abone ol'));
      shop.holds!.complete();
      await tester.settle();
      expect(isOn(tester, 'Abone ol'), isTrue);
      expect(tester.getRect(button('Abone ol')), before);
    });

    for (final problem in [ShopProblem.silent, ShopProblem.offline]) {
      testApp('without a price there is nothing to buy (${problem.name})', (
        tester,
        app,
      ) async {
        final shop = FakeShop(app)..problem = problem;
        await app.open(tester, path: Links.licence);
        await tester.settle();
        expect(find.text('Fiyat şu an alınamıyor'), findsOneWidget);
        expect(button('Abone ol'), findsNothing);

        shop.problem = null;
        await tester.tap(button('Tekrar dene'));
        await tester.settle();
        expect(find.text('₺249,99'), findsOneWidget);
        expect(isOn(tester, 'Abone ol'), isTrue);
      });
    }

    testApp('a phone without it sends the person to another one', (
      tester,
      app,
    ) async {
      FakeShop(app).problem = ShopProblem.noStore;
      await app.open(tester, path: Links.licence);
      await tester.settle();
      expect(
        find.textContaining('Başka bir telefonda aynı e-postayla'),
        findsOneWidget,
      );
      expect(find.byType(FbButton), findsNothing);
      expect(find.text('Yıllık abonelik'), findsNothing);
    });

    testApp('says so when it fails in the middle', (tester, app) async {
      final shop = FakeShop(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      shop.problem = ShopProblem.silent;
      await tester.tap(button('Abone ol'));
      await tester.settle();
      expect(find.textContaining('Google Play yanıt vermedi'), findsOneWidget);
      expect(isOn(tester, 'Abone ol'), isTrue);
    });

    testApp('pays for another e-mail: two ways out', (tester, app) async {
      FakeShop(app).bought = Checkout.elsewhere;
      final opened = watchOutside(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(button('Abone ol'));
      await tester.settle();
      expect(find.textContaining('başka bir e-posta için'), findsOneWidget);
      await tester.tap(button('Google Play’i aç'));
      await tester.settle();
      expect(opened.single.host, 'play.google.com');
      expect(app.path, Links.licence);

      await tester.tap(button('Abone ol'));
      await tester.settle();
      await tester.tap(button('Öbür e-postayla gir'));
      await tester.settle();
      expect(find.text('Bu telefondan çıkış yapılsın mı?'), findsOneWidget);
      await tester.tap(find.text(app.l10n.coreSignOut).last);
      await tester.settle();
      expect(app.path, Links.welcome);
    });

    testApp('waits for the money, unless one pays in another way after all', (
      tester,
      app,
    ) async {
      FakeShop(app).bought = Checkout.waits;
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(button('Abone ol'));
      await tester.settle();
      expect(find.text('Ödemen bekleniyor'), findsOneWidget);
      expect(find.textContaining('₺'), findsNothing);
      expect(button('Abone ol'), findsNothing);
      await tester.tap(button('Başka türlü öde'));
      await tester.settle();
      expect(isOn(tester, 'Abone ol'), isTrue);
    });

    testApp('has the money, and our server hears of it later', (
      tester,
      app,
    ) async {
      FakeShop(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(button('Abone ol'));
      await tester.pump(const Duration(seconds: 3));
      await tester.pump(const Duration(seconds: 6));
      await tester.settle();
      expect(find.text('Ödemen alındı'), findsOneWidget);
      app.server.answer(refresh, paidLicenceJson());
      await tester.tap(button('Tekrar dene'));
      await tester.settle();
      expect(find.text('Aboneliğin açık'), findsOneWidget);
    });

    testApp('has nothing to restore', (tester, app) async {
      FakeShop(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(find.text('Geri yükle'));
      await tester.settle();
      expect(
        find.text('Bu Google hesabında Fambrella aboneliği yok.'),
        findsOneWidget,
      );
    });

    testApp('restores what was bought before', (tester, app) async {
      FakeShop(app).restored = Checkout.paid;
      app.server.answer(refresh, paidLicenceJson());
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(find.text('Geri yükle'));
      await tester.settle();
      expect(find.text('Aboneliğin açık'), findsOneWidget);
    });
  });

  group('when it is over', () {
    testApp('the app begins with the page that opens it again', (
      tester,
      app,
    ) async {
      setLicence(app, endedJson);
      FakeShop(app);
      await app.open(tester, path: Links.home, leadsTo: Links.licence);
      expect(find.text('Fambrella bu telefonda kapalı'), findsOneWidget);
      expect(
        find.text('Ücretsiz günlerin 29 Aralık günü bitti.'),
        findsOneWidget,
      );
      expect(find.textContaining('SOS yine çalışır'), findsOneWidget);
      expect(find.byTooltip(app.l10n.coreClose), findsNothing);
      // It is not the free days any more, so nothing is said about them.
      expect(find.textContaining('Yılın bugün başlar'), findsNothing);
    });

    testApp('a year reads differently from the free days', (tester, app) async {
      setLicence(app, endedYearJson);
      FakeShop(app);
      await app.open(tester, path: Links.home, leadsTo: Links.licence);
      expect(find.text('Aboneliğin 29 Aralık günü bitti.'), findsOneWidget);
    });

    testApp('it closes at once, and without a word from the clock', (
      tester,
      app,
    ) async {
      FakeShop(app);
      await app.open(tester);
      await tester.settle();
      await tester.pump(const Duration(days: 8));
      await tester.settle();
      expect(app.path, Links.home, reason: 'only the server closes it');
      app.server.emit('licence.changed', endedJson);
      await tester.settle();
      expect(app.path, Links.licence);
    });

    testApp('subscribing opens the umbrella and leads home', (
      tester,
      app,
    ) async {
      setLicence(app, endedJson);
      FakeShop(app);
      await app.open(tester, path: Links.home, leadsTo: Links.licence);
      setLicence(app, paidLicenceJson());
      await tester.tap(button('Abone ol'));
      await tester.settle();
      expect(find.text('Şemsiyen açık'), findsOneWidget);
      await tester.tap(button(app.l10n.coreContinue));
      await tester.settle();
      expect(app.path, Links.home);
    });

    testApp('SOS, my data, help and the way out stay open', (
      tester,
      app,
    ) async {
      setLicence(app, endedJson);
      FakeShop(app);
      await app.open(tester, path: Links.home, leadsTo: Links.licence);
      await tester.tap(find.byTooltip(app.l10n.settingsTitle));
      await tester.settle();
      expect(app.path, Links.settings);
      expect(
        [
          for (final row in tester.widgetList<FbRow>(find.byType(FbRow)))
            row.title,
        ],
        [
          'Ayşe',
          'Dil',
          'Gizlilik ve verilerim',
          'Yardım',
          'Aileden ayrıl',
          'Bu telefondan çıkış yap',
        ],
      );
      await tester.tap(find.byTooltip(app.l10n.coreBack));
      await tester.settle();
      expect(app.path, Links.licence);
      await tester.tap(find.text('SOS'));
      await tester.settle();
      expect(app.path, Links.emergency);
    });

    testApp('where the alarms are closed too, the number is there', (
      tester,
      app,
    ) async {
      setLicence(app, {...endedJson, 'alarms': false});
      FakeShop(app);
      await app.open(tester, path: Links.home, leadsTo: Links.licence);
      expect(
        find.text('SOS çalışmaz. Acil durumda 112 numarasını ara'),
        findsOneWidget,
      );
      await tester.tap(find.text('112'));
      await tester.settle();
      expect(app.phone.alert.calls, contains('dialEmergency'));
      expect(app.path, Links.licence);
    });
  });

  group('with the big buttons', () {
    testApp('one sentence, one button, and help', me: 'nermin', (
      tester,
      app,
    ) async {
      setLicence(app, endedJson, me: 'nermin');
      useBigButtons(app);
      final shop = FakeShop(app);
      await app.open(tester, path: Links.home, leadsTo: Links.licence);
      expect(find.text('Fambrella kapalı'), findsOneWidget);
      expect(find.text('Yılda ₺249,99'), findsOneWidget);
      expect(find.text('Yardım iste'), findsOneWidget);
      await tester.tap(find.text('Abone ol'));
      await tester.settle();
      expect(shop.calls, contains(('buy', licenceId)));
    });
  });

  group('paid', () {
    testApp('it says until when, for whom and where to end it', (
      tester,
      app,
    ) async {
      setLicence(app, paidLicenceJson());
      FakeShop(app);
      final opened = watchOutside(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      expect(find.text('Aboneliğin açık'), findsWidgets);
      expect(
        find.text('30 Aralık 2027 günü yenilenir · ₺249,99'),
        findsOneWidget,
      );
      expect(find.textContaining('example.com'), findsOneWidget);
      await tester.tap(find.text('Aboneliği yönet'));
      await tester.settle();
      expect(opened.single.queryParameters['sku'], 'fambrella_yearly');
    });

    testApp('cancelled, it says when it ends', (tester, app) async {
      setLicence(app, paidLicenceJson(renews: false));
      FakeShop(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      expect(
        find.text('30 Aralık 2027 günü biter, yenilenmez'),
        findsOneWidget,
      );
    });

    testApp('while the store collects again there is no date in the past', (
      tester,
      app,
    ) async {
      setLicence(
        app,
        licenceJson(
          state: 'active',
          until: ago(const Duration(days: 2)),
          renews: true,
          store: 'play',
        ),
      );
      FakeShop(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      expect(find.text('Aboneliğin açık'), findsWidgets);
      expect(find.textContaining('yenilenir'), findsNothing);
    });
  });

  testApp('the settings say it in one row', (tester, app) async {
    FakeShop(app);
    await app.open(tester, path: Links.settings);
    await tester.settle();
    expect(find.text('Ücretsiz, son gün 5 Ocak'), findsOneWidget);
    await tester.tap(find.text('Abonelik'));
    await tester.settle();
    expect(app.path, Links.licence);
    await tester.tap(find.byTooltip(app.l10n.coreClose));
    await tester.settle();
    expect(app.path, Links.settings);
  });
}
