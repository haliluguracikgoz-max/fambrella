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
      expect(
        find.textContaining('Bugün ödersin ve yılın bugün başlar.'),
        findsOneWidget,
      );
      expect(find.textContaining('her yıl yenilenir'), findsOneWidget);
      expect(find.textContaining('kendi aboneliği'), findsOneWidget);

      await tester.tap(find.byTooltip(app.l10n.coreClose));
      await tester.settle();
      expect(app.path, Links.home);
    });

    testApp('while the app is tried out they last for weeks', (
      tester,
      app,
    ) async {
      setLicence(app, longTrialJson);
      final shop = FakeShop(app);
      app.server.answer(refresh, paidLicenceJson());
      await app.open(tester, path: Links.settings);
      await tester.settle();
      expect(find.text('Ücretsiz, son gün 22 Şubat'), findsOneWidget);
      await tester.tap(find.text('Abonelik'));
      await tester.settle();
      expect(find.text('Ücretsiz, son gün 22 Şubat'), findsOneWidget);
      // Whoever is in no hurry learns what paying today means.
      expect(find.textContaining('Bugün ödersin'), findsOneWidget);
      await tester.tap(button('Abone ol'));
      await tester.settle();
      expect(shop.calls, contains(('buy subscription', licenceId)));
      expect(find.text('Aboneliğin açık'), findsOneWidget);

      // What was bought with a test card is over after half an hour.
      setLicence(app, longTrialJson);
      app.server.emit('licence.changed', longTrialJson);
      await tester.settle();
      expect(find.text('Ücretsiz, son gün 22 Şubat'), findsOneWidget);
      expect(isOn(tester, 'Abone ol'), isTrue);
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
      expect(shop.calls, contains(('buy subscription', licenceId)));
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
      expect(shop.calls, contains(('buy subscription', licenceId)));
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

    testApp('pays for another e-mail: sign in with that one, or pay once', (
      tester,
      app,
    ) async {
      final shop = FakeShop(app)
        ..bought = Checkout.elsewhere
        ..boughtOnce = Checkout.paid;
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(button('Abone ol'));
      await tester.settle();
      expect(find.textContaining('başka bir e-posta için'), findsOneWidget);
      expect(find.textContaining('₺249,99, kendiliğinden'), findsOneWidget);
      await tester.tap(button('Öbür e-postayla gir'));
      await tester.settle();
      expect(find.text('Bu telefondan çıkış yapılsın mı?'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.settle();

      app.server.answer(refresh, paidYearJson());
      await tester.tap(button('Abone ol'));
      await tester.settle();
      await tester.tap(button('1 yıl için bir kez öde'));
      await tester.settle();
      expect(shop.calls, contains(('buy year', licenceId)));
      expect(find.text('Yılın ödendi'), findsOneWidget);
    });

    testApp('sells no single year: then only another account is left', (
      tester,
      app,
    ) async {
      FakeShop(app)
        ..bought = Checkout.elsewhere
        ..sellsYear = false;
      final opened = watchOutside(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(button('Abone ol'));
      await tester.settle();
      expect(button('1 yıl için bir kez öde'), findsNothing);
      await tester.tap(button('Google Play’i aç'));
      await tester.settle();
      expect(opened.single.host, 'play.google.com');
      expect(app.path, Links.licence);

      await tester.tap(button('Abone ol'));
      await tester.settle();
      await tester.tap(button('Öbür e-postayla gir'));
      await tester.settle();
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
      await tester.tap(button('Google Play’de başka türlü öde'));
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
      // The page looks by itself, and nothing on it sounds like paying again.
      expect(tester.widget<FbButton>(button('Yenile')).busy, isTrue);
      expect(find.text('Tekrar dene'), findsNothing);
      app.server.answer(refresh, paidLicenceJson());
      await tester.pump(const Duration(seconds: 5));
      await tester.settle();
      expect(find.text('Aboneliğin açık'), findsOneWidget);
    });

    testApp('after a minute one can ask as well', (tester, app) async {
      FakeShop(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(button('Abone ol'));
      await tester.pump(const Duration(seconds: 3));
      await tester.pump(const Duration(seconds: 6));
      await tester.settle();
      await tester.pump(const Duration(minutes: 1));
      await tester.settle();
      expect(tester.widget<FbButton>(button('Yenile')).busy, isFalse);
      final asked = app.server.called(refresh).length;
      await tester.pump(const Duration(minutes: 1));
      expect(app.server.called(refresh), hasLength(asked));

      app.server.answer(refresh, paidLicenceJson());
      await tester.tap(button('Yenile'));
      await tester.settle();
      expect(find.text('Aboneliğin açık'), findsOneWidget);
    });

    testApp('says no: that stays on the page until the next try', (
      tester,
      app,
    ) async {
      const words = 'Satın alma tamamlanmadı. Tekrar deneyebilirsin.';
      final shop = FakeShop(app)..bought = Checkout.failed;
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(button('Abone ol'));
      await tester.settle();
      await tester.pump(const Duration(minutes: 1));
      expect(find.text(words), findsOneWidget);
      expect(isOn(tester, 'Abone ol'), isTrue);

      shop.bought = Checkout.cancelled;
      await tester.tap(button('Abone ol'));
      await tester.settle();
      expect(find.text(words), findsNothing);
    });

    testApp('does not answer: that stays as well', (tester, app) async {
      const words = 'Google Play yanıt vermedi. Biraz sonra tekrar dene.';
      final shop = FakeShop(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      shop.problem = ShopProblem.silent;
      await tester.tap(button('Abone ol'));
      await tester.settle();
      await tester.pump(const Duration(minutes: 1));
      expect(find.text(words), findsOneWidget);
    });

    testApp('no internet: that is only said as long as it is so', (
      tester,
      app,
    ) async {
      const words = 'İnternet bağlantısı yok';
      final shop = FakeShop(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      app.setOnline(false);
      shop.problem = ShopProblem.offline;
      await tester.tap(button('Abone ol'));
      await tester.settle();
      expect(
        find.descendant(of: find.byType(FbProblem), matching: find.text(words)),
        findsOneWidget,
      );
      shop.problem = null;
      app.setOnline(true);
      await tester.settle();
      expect(find.byType(FbProblem), findsNothing);
      expect(isOn(tester, 'Abone ol'), isTrue);
    });

    testApp('the price comes by itself with the internet', (tester, app) async {
      final shop = FakeShop(app)..problem = ShopProblem.offline;
      await app.open(tester, path: Links.licence);
      await tester.settle();
      app.setOnline(false);
      await tester.settle();
      expect(find.text('Fiyat şu an alınamıyor'), findsOneWidget);
      shop.problem = null;
      app.setOnline(true);
      await tester.settle();
      expect(find.text('₺249,99'), findsOneWidget);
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
        find.text(
          'Ücretsiz günlerin 29 Aralık günü bitti. '
          'Yeniden açmak için yıllık abonelik gerekir.',
        ),
        findsOneWidget,
      );
      expect(find.textContaining('SOS yine çalışır'), findsOneWidget);
      expect(find.byTooltip(app.l10n.coreClose), findsNothing);
      // It is not the free days any more, so nothing is said about them.
      expect(find.textContaining('yılın bugün başlar'), findsNothing);
    });

    testApp('a year reads differently from the free days', (tester, app) async {
      setLicence(app, endedYearJson);
      FakeShop(app);
      final opened = watchOutside(app);
      await app.open(tester, path: Links.home, leadsTo: Links.licence);
      expect(
        find.textContaining('Aboneliğin 29 Aralık günü bitti.'),
        findsOneWidget,
      );
      // Google may still be trying to collect the money, so the way to end it stays.
      await tester.tap(find.byTooltip(app.l10n.settingsTitle));
      await tester.settle();
      await tester.tap(find.text('Aboneliği yönet'));
      expect(opened.single.path, '/store/account/subscriptions');
    });

    testApp(
      'it opens again without a payment, when the free days begin later',
      (tester, app) async {
        setLicence(app, endedJson);
        FakeShop(app);
        await app.open(tester, path: Links.home, leadsTo: Links.licence);
        setLicence(app, longTrialJson);
        app.server.emit('licence.changed', longTrialJson);
        await tester.settle();
        expect(find.text('Şemsiyen açık'), findsOneWidget);
        expect(find.text('Ücretsiz, son gün 22 Şubat'), findsOneWidget);
        expect(button('Abone ol'), findsNothing);
        await tester.tap(button(app.l10n.coreContinue));
        await tester.settle();
        expect(app.path, Links.home);
      },
    );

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
      setLicence(app, endedWithoutAlarmsJson);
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
      expect(shop.calls, contains(('buy subscription', licenceId)));
    });

    testApp('a store that says no takes the place of the sentence', (
      tester,
      app,
    ) async {
      setLicence(app, endedJson, me: 'nermin');
      useBigButtons(app);
      FakeShop(app).bought = Checkout.failed;
      await app.open(tester, path: Links.licence);
      await tester.settle();
      final sentence = app.l10n.licenceNeeded;
      expect(find.text(sentence), findsOneWidget);
      await tester.tap(find.text('Abone ol'));
      await tester.settle();
      expect(
        find.text('Satın alma tamamlanmadı. Tekrar deneyebilirsin.'),
        findsOneWidget,
      );
      expect(find.text(sentence), findsNothing);
    }, me: 'nermin');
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

  group('from 13 to 17', () {
    /// Everything somebody can read on the page.
    String words(WidgetTester tester) => [
      for (final text in tester.widgetList<Text>(find.byType(Text)))
        text.data ?? text.textSpan!.toPlainText(),
    ].join('\n').toLowerCase();

    testApp('a year is paid once, and a parent can approve it', me: 'zeynep', (
      tester,
      app,
    ) async {
      final shop = FakeShop(app)..bought = Checkout.waits;
      await app.open(tester, path: Links.licence);
      await tester.settle();
      expect(find.text('1 yıl'), findsOneWidget);
      expect(find.text('₺249,99'), findsOneWidget);
      expect(
        find.text(
          'Kendiliğinden yenilenmez. Elindeki günlerin üstüne eklenir. '
          'Annen, baban veya vasin onaylayabilir ya da ödeyebilir.',
        ),
        findsOneWidget,
      );
      expect(find.text('Geri yükle'), findsNothing);
      expect(words(tester), isNot(contains('abone')));

      await tester.tap(button('Satın al'));
      await tester.settle();
      expect(shop.calls.toSet(), {
        ('offer year', licenceId),
        ('buy year', licenceId),
      });
      expect(find.text('Onay bekleniyor'), findsOneWidget);
      expect(find.textContaining('bir yılın kendiliğinden'), findsOneWidget);
      expect(words(tester), isNot(contains('abone')));
      await tester.tap(button('Tekrar iste'));
      await tester.settle();
      expect(isOn(tester, 'Satın al'), isTrue);
    });

    testApp('approved days later it opens by itself', me: 'zeynep', (
      tester,
      app,
    ) async {
      setLicence(app, endedJson, me: 'zeynep');
      FakeShop(app).bought = Checkout.waits;
      await app.open(tester, path: Links.home, leadsTo: Links.licence);
      expect(words(tester), isNot(contains('abone')));
      await tester.tap(button('Satın al'));
      await tester.settle();
      expect(find.text('Onay bekleniyor'), findsOneWidget);

      setLicence(app, paidYearJson(), me: 'zeynep');
      app.server.emit('licence.changed', paidYearJson());
      await tester.settle();
      expect(find.text('Şemsiyen açık'), findsOneWidget);
      expect(find.text('5 Ocak 2028 günü biter, yenilenmez'), findsOneWidget);
      expect(app.read(purchaseProvider), isNull);
    });

    testApp('when the year is over it says so', me: 'zeynep', (
      tester,
      app,
    ) async {
      setLicence(app, endedOnceJson, me: 'zeynep');
      FakeShop(app);
      await app.open(tester, path: Links.home, leadsTo: Links.licence);
      expect(
        find.textContaining('Ödediğin yıl 29 Aralık günü bitti.'),
        findsOneWidget,
      );
      // No days are left to which it could be added.
      expect(find.textContaining('Elindeki günlerin'), findsNothing);
      expect(words(tester), isNot(contains('abone')));
    });

    testApp('with the big buttons the same', me: 'zeynep', (tester, app) async {
      setLicence(app, endedJson, me: 'zeynep');
      useBigButtons(app, me: 'zeynep');
      final shop = FakeShop(app)..bought = Checkout.waits;
      await app.open(tester, path: Links.home, leadsTo: Links.licence);
      expect(find.text('1 yıl için ₺249,99'), findsOneWidget);
      expect(words(tester), isNot(contains('abone')));
      await tester.tap(find.text('Satın al'));
      await tester.settle();
      expect(shop.calls, contains(('buy year', licenceId)));
      expect(find.text('Onay bekleniyor'), findsOneWidget);
      expect(button('Tekrar iste'), findsOneWidget);
    });

    testApp('without the store another phone can pay', me: 'zeynep', (
      tester,
      app,
    ) async {
      FakeShop(app).problem = ShopProblem.noStore;
      await app.open(tester, path: Links.licence);
      await tester.settle();
      expect(find.textContaining('aynı e-postayla ödenirse'), findsOneWidget);
      expect(words(tester), isNot(contains('abone')));
    });
  });

  group('a single year that is paid', () {
    testApp('says until when, and there is nothing to end', me: 'zeynep', (
      tester,
      app,
    ) async {
      setLicence(app, paidYearJson(), me: 'zeynep');
      final shop = FakeShop(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      expect(find.text('Yılın ödendi'), findsWidgets);
      expect(find.text('5 Ocak 2028 günü biter, yenilenmez'), findsOneWidget);
      expect(find.text('Aboneliği yönet'), findsNothing);
      expect(button('Satın al'), findsNothing);
      expect(shop.calls, isEmpty, reason: 'nothing is for sale');
    });

    testApp('offers the next one in its last days', me: 'zeynep', (
      tester,
      app,
    ) async {
      setLicence(app, yearNearlyOverJson, me: 'zeynep');
      final shop = FakeShop(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      expect(find.text('Yılın ödendi'), findsWidgets);
      expect(
        find.textContaining('Elindeki günlerin üstüne eklenir.'),
        findsOneWidget,
      );
      app.server.answer(
        refresh,
        paidYearJson(until: '2028-01-01T12:00:00.000Z'),
      );
      await tester.tap(button('Satın al'));
      await tester.settle();
      expect(shop.calls, contains(('buy year', licenceId)));
      expect(find.text('1 Ocak 2028 günü biter, yenilenmez'), findsOneWidget);
      expect(button('Satın al'), findsNothing);
    });

    testApp('and while that waits, it says for what', me: 'zeynep', (
      tester,
      app,
    ) async {
      setLicence(app, yearNearlyOverJson, me: 'zeynep');
      FakeShop(app).bought = Checkout.waits;
      await app.open(tester, path: Links.licence);
      await tester.settle();
      await tester.tap(button('Satın al'));
      await tester.settle();
      expect(find.text('Yılın ödendi'), findsWidgets);
      expect(find.text('Onay bekleniyor'), findsOneWidget);
    });

    testApp('stands in the settings as what it is', me: 'zeynep', (
      tester,
      app,
    ) async {
      setLicence(app, paidYearJson(), me: 'zeynep');
      FakeShop(app);
      await app.open(tester, path: Links.settings);
      await tester.settle();
      expect(find.text('Ödeme'), findsOneWidget);
      expect(find.text('Ödendi, son gün 5 Ocak 2028'), findsOneWidget);
      expect(find.text('Abonelik'), findsNothing);
    });
  });

  // Google's rule for everything that is sold, see `store/console/subscription.md` 7.
  group('whoever reads the page knows', () {
    const large = [Look.tr, Look.trHuge, Look.arHuge, Look.deLarge];
    final forms = <String, (String, Json)>{
      'during the free days': ('ayse', licenceJson()),
      'when they are over': ('ayse', endedJson),
      'when a year is over': ('ayse', endedYearJson),
      'from 13 to 17': ('zeynep', licenceJson()),
      'from 13 to 17, when it is over': ('zeynep', endedOnceJson),
      'before a single year ends': ('zeynep', yearNearlyOverJson),
    };
    for (final MapEntry(key: form, value: (me, licence)) in forms.entries) {
      for (final isSimple in [false, if (licence['state'] == 'ended') true]) {
        for (final look in large) {
          testApp(
            'what it costs, how long, and what works without it: '
            '$form${isSimple ? ', big buttons' : ''}, $look',
            me: me,
            look: look,
            (tester, app) async {
              final l10n = app.l10n;
              final isOnce = me == 'zeynep';
              setLicence(app, licence, me: me);
              if (isSimple) useBigButtons(app, me: me);
              FakeShop(app);
              await app.open(tester, path: Links.licence);
              await tester.settle();
              Matcher once() => findsOneWidget;
              expect(find.textContaining('₺249,99'), once());
              expect(
                find.textContaining(
                  isSimple
                      ? isOnce
                            ? l10n.licenceOncePrice(price: '₺249,99')
                            : l10n.licencePerYear(price: '₺249,99')
                      : isOnce
                      ? l10n.licenceOnce
                      : l10n.licenceYearly,
                ),
                findsWidgets,
              );
              expect(
                find.textContaining(
                  isOnce
                      ? l10n.licenceOnceRenews
                      : isSimple
                      ? l10n.licenceBigNote
                      : l10n.licenceRenews,
                ),
                once(),
              );
              if (licence['state'] == 'ended' && !isSimple) {
                expect(find.text(l10n.licenceStopped), once());
                expect(find.text(l10n.licenceSosWorks), once());
              } else {
                expect(find.textContaining(l10n.licenceWithout), once());
              }
              expect(find.text(l10n.licenceTerms), once());
              expect(find.text(l10n.licencePrivacy), once());
            },
          );
        }
      }
    }

    testApp('where the alarms are closed too, that nothing works', (
      tester,
      app,
    ) async {
      setLicence(app, licenceJson(alarmsWhenOff: false));
      FakeShop(app);
      await app.open(tester, path: Links.licence);
      await tester.settle();
      expect(find.textContaining('SOS da çalışmaz'), findsOneWidget);
      expect(find.textContaining('yalnızca SOS'), findsNothing);
    });

    for (final language in FbLanguage.values) {
      testApp(
        'the price without scrolling, however large the letters: '
        '${language.code}',
        me: 'nermin',
        look: Look(language: language, textScale: 2),
        (tester, app) async {
          setLicence(app, endedJson, me: 'nermin');
          useBigButtons(app);
          FakeShop(app);
          await app.open(tester, path: Links.licence);
          await tester.settle();
          final help = tester.getRect(find.byType(FbHold)).top;
          for (final words in [
            app.l10n.licenceSubscribe,
            app.l10n.licencePerYear(price: '₺249,99'),
          ]) {
            expect(tester.getRect(find.text(words)).bottom, lessThan(help));
          }
          // Something below the tile shows that the page goes on.
          final next = tester.getRect(find.text(app.l10n.licenceNeeded)).top;
          expect(next, lessThan(help - 40));
        },
      );
    }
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
