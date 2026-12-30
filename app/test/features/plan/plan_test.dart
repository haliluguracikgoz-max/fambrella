import 'dart:async';

import 'package:fambrella/app/gone_page.dart';
import 'package:fambrella/domain/session/legal.dart';
import 'package:fambrella/features/plan/data/offers.dart';
import 'package:fambrella/features/plan/data/payment.dart';
import 'package:flutter/widgets.dart';

import '../../support/app.dart';
import 'plan_samples.dart';

void main() {
  test('a month is written as the shop writes the year', () {
    String? month(String price, double amount) => perMonth(
      PlusOffer(
        id: 'offer',
        period: PlusPeriod.yearly,
        price: price,
        amount: amount,
      ),
    );
    expect(month('₺399,99', 399.99), '₺33,33');
    expect(month(r'$39.99', 39.99), r'$3.33');
    expect(month('39,99 €', 39.99), '3,33 €');
    expect(month('¥4,800', 4800), '¥400');
    expect(month('₩39,000', 39000), '₩3,250');
    expect(month('Rp 159.000,00', 159000), 'Rp 13.250,00');
    expect(month('CHF 1’200.00', 1200), 'CHF 100.00');
    // Digits we do not read: rather nothing than something wrong.
    expect(month('٣٩٫٩٩ ر.س', 39.99), isNull);
  });

  Finder get() => find.widgetWithText(FbButton, 'Plus’a geç');

  testApp('buys what is chosen, and the family has it', (tester, app) async {
    final play = FakePlay(app);
    await app.open(tester, path: Links.plan);
    await tester.settle();
    expect(find.text('Bir ay geriye bak'), findsOneWidget);
    expect(find.text('₺399,99'), findsOneWidget);
    expect(find.text('Ayda ₺33,33'), findsOneWidget);
    expect(find.text('₺49,99'), findsOneWidget);
    // How it renews, where it ends, what stays free.
    expect(find.textContaining('kendiliğinden yenilenir'), findsOneWidget);
    expect(find.textContaining('hep ücretsizdir'), findsOneWidget);

    await tester.tap(get());
    await tester.settle();
    expect(play.bought, [(yearly, accountId: accountOf(familyId))]);
    expect(play.proofs.single['familyId'], familyId);
    expect(play.confirmed, ['token-1']);
    expect(find.text('Fambrella Plus açık'), findsOneWidget);
    expect(
      find.textContaining('Abonelik kendiliğinden yenilenir.'),
      findsOneWidget,
    );
    expect(get(), findsNothing);
  });

  testApp('by the month as well', (tester, app) async {
    final play = FakePlay(app);
    await app.open(tester, path: Links.plan);
    await tester.settle();
    await tester.tap(find.text('Aylık'));
    await tester.pump();
    await tester.tap(get());
    await tester.settle();
    expect(play.bought.single.$1, monthly);
  });

  testApp('both texts that hold for a buyer are one tap away', (
    tester,
    app,
  ) async {
    FakePlay(app);
    final opened = <LegalPage>[];
    app.replace.add(
      openLegalPageProvider.overrideWithValue((page) async {
        opened.add(page);
      }),
    );
    await app.open(tester, path: Links.plan);
    await tester.settle();
    await tester.tap(find.text('Kullanım Koşulları'));
    await tester.tap(find.text('Gizlilik Politikası'));
    expect(opened, [LegalPage.terms, LegalPage.privacy]);
  });

  testApp('as long as nothing is for sale there is no price', (
    tester,
    app,
  ) async {
    FakePlay(app).sells = const [];
    await app.open(tester, path: Links.plan);
    await tester.settle();
    final button = tester.widget<FbButton>(
      find.widgetWithText(FbButton, 'Yakında'),
    );
    expect(button.onPressed, isNull);
    expect(find.textContaining('₺'), findsNothing);
    expect(find.textContaining('kendiliğinden yenilenir'), findsNothing);
    expect(get(), findsNothing);
  });

  testApp('without an answer of Google Play neither price nor button', (
    tester,
    app,
  ) async {
    final play = FakePlay(app)..isSilent = true;
    await app.open(tester, path: Links.plan);
    await tester.settle();
    expect(find.textContaining('Google Play yanıt vermedi'), findsOneWidget);
    expect(find.textContaining('₺'), findsNothing);
    expect(get(), findsNothing);

    play.isSilent = false;
    await tester.tap(find.text('Tekrar dene'));
    await tester.settle();
    expect(find.text('₺399,99'), findsOneWidget);
    expect(get(), findsOneWidget);
  });

  testApp('nothing jumps when the prices arrive', (tester, app) async {
    final play = _SlowPlay(app);
    await app.open(tester, path: Links.plan);
    await tester.settle();
    expect(get().hitTestable(), findsNothing);
    final before = tester.getRect(find.text('Bir ay geriye bak'));
    final button = tester.getRect(get());
    play.answers.complete(play.sells);
    await tester.settle();
    expect(get().hitTestable(), findsOneWidget);
    expect(tester.getRect(get()), button);
    expect(tester.getRect(find.text('Bir ay geriye bak')), before);
  });

  testApp('nobody pays twice while our server cannot be reached', (
    tester,
    app,
  ) async {
    final play = FakePlay(app);
    await app.open(tester, path: Links.plan);
    await tester.settle();
    app.setOnline(false);
    await tester.tap(get());
    await tester.settle();
    expect(find.text('Ödemen alındı'), findsOneWidget);
    expect(get(), findsNothing);

    // Closed and open again.
    await tester.tap(find.byIcon(FbIcons.x));
    await tester.settle();
    app.router.push(Links.plan).ignore();
    await tester.settle();
    expect(find.text('Ödemen alındı'), findsOneWidget);
    expect(play.confirmed, isEmpty);

    app.setOnline(true);
    await tester.settle();
    expect(play.confirmed, ['token-1']);
    expect(find.text('Fambrella Plus açık'), findsOneWidget);
  });

  testApp('says why our server refuses a payment', (tester, app) async {
    const words = 'Bu satın alma başka bir hesaba ait.';
    final play = FakePlay(app)
      ..refusal = const FakeError(422, 'purchase_invalid', message: words);
    await app.open(tester, path: Links.plan);
    await tester.settle();
    await tester.tap(get());
    await tester.settle();
    expect(find.text(words), findsOneWidget);
    expect(play.confirmed, isEmpty);
    expect(get(), findsOneWidget);
  });

  testApp('whoever changes their mind has bought nothing', (tester, app) async {
    final play = FakePlay(app)..ending = const NotBought();
    await app.open(tester, path: Links.plan);
    await tester.settle();
    await tester.tap(get());
    await tester.settle();
    expect(play.bought, hasLength(1));
    expect(play.proofs, isEmpty);
    expect(tester.widget<FbButton>(get()).onPressed, isNotNull);
    expect(tester.widget<FbButton>(get()).busy, isFalse);
  });

  testApp('says so when the window of Google Play does not open', (
    tester,
    app,
  ) async {
    final play = FakePlay(app);
    await app.open(tester, path: Links.plan);
    await tester.settle();
    play.isSilent = true;
    await tester.tap(get());
    await tester.settle();
    expect(find.textContaining('Google Play yanıt vermedi'), findsOneWidget);
    expect(tester.widget<FbButton>(get()).busy, isFalse);
  });

  testApp('waits for money that takes its time', (tester, app) async {
    final play = FakePlay(app)..ending = const PaymentWaits();
    await app.open(tester, path: Links.plan);
    await tester.settle();
    await tester.tap(get());
    await tester.settle();
    expect(find.text('Ödemen bekleniyor'), findsOneWidget);
    expect(get(), findsNothing);
    play.arrive();
    await tester.settle();
    expect(find.text('Fambrella Plus açık'), findsOneWidget);
  });

  group('somebody who pays for another family', () {
    testApp('is asked before it moves', (tester, app) async {
      joinOther(app);
      final play = FakePlay(app)..isPaidFor(otherId);
      await app.open(tester, path: Links.plan);
      await tester.settle();
      expect(find.text('Aboneliğin başka bir ailede'), findsOneWidget);
      expect(find.textContaining('₺'), findsNothing);
      expect(play.payers, {otherId: 'ayse-demir'});

      await tester.tap(find.text('Bu aileye taşı'));
      await tester.settle();
      expect(play.proofs.last['familyId'], familyId);
      expect(play.payers, {familyId: 'ayse'});
      expect(find.text('Fambrella Plus açık'), findsOneWidget);
    });

    testApp('hears that it did not work', (tester, app) async {
      joinOther(app);
      final play = FakePlay(app)..isPaidFor(otherId);
      await app.open(tester, path: Links.plan);
      await tester.settle();
      app.setOnline(false);
      await tester.tap(find.text('Bu aileye taşı'));
      await tester.settle();
      expect(find.text(app.l10n.coreOfflineTitle), findsWidgets);
      expect(play.payers, {otherId: 'ayse-demir'});
      final button = find.widgetWithText(FbButton, 'Bu aileye taşı');
      expect(tester.widget<FbButton>(button).busy, isFalse);
    });

    testApp('it never moves by itself when one buys again', (
      tester,
      app,
    ) async {
      joinOther(app);
      final play = FakePlay(app)..payers[otherId] = 'ayse-demir';
      await app.open(tester, path: Links.plan);
      await tester.settle();
      // Google Play says that she has it already.
      play.ending = Paid(purchaseFor(otherId, isConfirmed: true));
      await tester.tap(get());
      await tester.settle();
      expect(play.payers, {otherId: 'ayse-demir'});
      expect(find.text('Aboneliğin başka bir ailede'), findsOneWidget);
    });
  });

  group('a family that has it', () {
    testApp('whoever pays manages it at Google Play', (tester, app) async {
      final opened = <Uri>[];
      var hasPlay = true;
      final play = FakePlay(app)..isPaidFor(familyId);
      app.replace.add(
        openOutsideProvider.overrideWithValue((uri) async {
          opened.add(uri);
          return hasPlay;
        }),
      );
      await app.open(tester, path: Links.plan);
      await tester.settle();
      expect(find.textContaining('kendiliğinden yenilenir'), findsOneWidget);
      await tester.tap(find.text('Aboneliği yönet'));
      await tester.settle();
      expect(opened.single.host, 'play.google.com');
      expect(opened.single.queryParameters, {
        'sku': 'family_plus',
        'package': 'online.fambrella.app',
      });

      // Cancelled there. Our server hears of it as soon as she is back.
      final before = play.proofs.length;
      play.renews = false;
      tester.binding
        ..handleAppLifecycleStateChanged(AppLifecycleState.inactive)
        ..handleAppLifecycleStateChanged(AppLifecycleState.hidden)
        ..handleAppLifecycleStateChanged(AppLifecycleState.inactive)
        ..handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.settle();
      expect(play.proofs, hasLength(before + 1));
      expect(find.textContaining('Abonelik iptal edildi.'), findsOneWidget);

      hasPlay = false;
      await tester.tap(find.text('Aboneliği yönet'));
      await tester.settle();
      expect(find.textContaining('Google Play yanıt vermedi'), findsOneWidget);
    });

    testApp('the others read who does', (tester, app) async {
      FakePlay(app).payers[familyId] = 'mehmet';
      await app.open(tester, path: Links.plan);
      await tester.settle();
      expect(find.text('Aboneliği yönet'), findsNothing);
      expect(
        find.textContaining('Aboneliği Mehmet yönetiyor.'),
        findsOneWidget,
      );
    });

    testApp('nobody pays for a present', (tester, app) async {
      final play = FakePlay(app);
      app.server
        ..on(
          'GET $familyPath/plan',
          (_) => {...play.planOf(familyId), 'plan': 'plus'},
        )
        ..answer('GET $familyPath', {
          ...familyJson(),
          'family': {'id': familyId, 'name': familyName, 'plan': 'plus'},
        });
      await app.open(tester, path: Links.plan);
      await tester.settle();
      expect(find.text('Bütün aile son 30 günü görür.'), findsOneWidget);
      expect(find.byType(FbButton), findsNothing);
    });
  });

  testApp('nobody of 13 to 17 is offered anything', me: 'zeynep', (
    tester,
    app,
  ) async {
    FakePlay(app);
    app.server.answer('GET $familyPath', familyJson(me: 'zeynep'));
    await app.open(tester, path: Links.menu);
    await tester.settle();
    expect(find.text('Ayarlar'), findsOneWidget);
    expect(find.text('Fambrella Plus'), findsNothing);
    app.router.push(Links.plan).ignore();
    await tester.settle();
    expect(find.byType(FbGone), findsOneWidget);
    expect(find.byType(GonePage), findsNothing);
    expect(find.textContaining('₺'), findsNothing);
  });

  testApp('the X closes it', (tester, app) async {
    FakePlay(app);
    await app.open(tester, path: Links.menu);
    await tester.settle();
    await tester.ensureVisible(find.text('Fambrella Plus'));
    await tester.tap(find.text('Fambrella Plus'));
    await tester.settle();
    expect(app.path, Links.plan);
    await tester.tap(find.byIcon(FbIcons.x));
    await tester.settle();
    expect(app.path, Links.menu);
  });
}

/// Takes its time to say what things cost.
class _SlowPlay extends FakePlay {
  _SlowPlay(super.app);

  final answers = Completer<List<PlusOffer>>();

  @override
  Future<List<PlusOffer>> offers() => answers.future;
}
