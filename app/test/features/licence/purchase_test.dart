import 'dart:async';

import 'package:fambrella/features/licence/data/purchase.dart';
import 'package:fambrella/features/licence/data/shop.dart';

import '../../support/app.dart';
import 'licence_samples.dart';

void main() {
  const refresh = 'POST /me/licence/refresh';
  const second = Duration(seconds: 1);

  PurchaseController purchase(TestApp app) =>
      app.read(purchaseProvider.notifier);

  /// Signed in, and the server has said that the free days are on.
  FakeShop start(TestApp app, {String? before}) {
    final shop = FakeShop(app);
    if (before != null) app.settings.set('user.purchase', before);
    unawaited(app.read(licenceProvider.notifier).take(_trial));
    app.container.listen(purchaseProvider, (_, _) {});
    return shop;
  }

  testData('asks the server until it knows, and then no more', (time, app) {
    start(app);
    var asked = 0;
    app.server.on(
      refresh,
      (_) => ++asked < 2 ? licenceJson() : paidLicenceJson(),
    );
    unawaited(purchase(app).buy(Product.subscription));
    time.elapse(second);
    expect(app.read(purchaseProvider)?.step, PurchaseStep.paid);
    time.elapse(second * 10);
    expect(asked, 2);
    expect(app.read(licenceProvider)!.state, LicenceState.active);
    expect(app.read(purchaseProvider), isNull);
  });

  testData('paid without internet: it goes on when that is back', (time, app) {
    final shop = start(app);
    app.server.isOffline = true;
    unawaited(purchase(app).buy(Product.subscription));
    time.elapse(second * 20);
    expect(app.read(purchaseProvider)?.step, PurchaseStep.paid);
    expect(app.read(licenceProvider)!.state, LicenceState.trial);

    app.server.answer(refresh, paidLicenceJson());
    app
      ..setOnline(false)
      ..setOnline(true);
    time.elapse(second * 5);
    expect(shop.calls, contains(('report', licenceId)));
    expect(app.read(licenceProvider)!.state, LicenceState.active);
  });

  testData('the app ended in the middle: the next start goes on', (time, app) {
    final shop = start(
      app,
      before: 'begun subscription ${ago(const Duration(minutes: 2))}',
    );
    app.server.answer(refresh, paidLicenceJson());
    unawaited(purchase(app).follow());
    time.elapse(second);
    expect(shop.calls, [('report', licenceId)]);
    expect(app.read(licenceProvider)!.state, LicenceState.active);
  });

  testData('it remembers which of the two is on its way', (time, app) {
    start(app).boughtOnce = Checkout.waits;
    unawaited(purchase(app).buy(Product.year));
    time.elapse(second);
    const onItsWay = (step: PurchaseStep.waits, product: Product.year);
    expect(app.read(purchaseProvider), onItsWay);
    app.container.invalidate(purchaseProvider);
    expect(app.read(purchaseProvider), onItsWay, reason: 'after a new start');
  });

  testData('it was only looked at: then it is forgotten', (time, app) {
    start(app, before: 'begun subscription ${ago(const Duration(minutes: 2))}');
    unawaited(purchase(app).follow());
    time.elapse(second);
    expect(app.read(purchaseProvider), isNull);
    expect(app.settings['user.purchase'], isNull);
  });

  testData('without anything begun the store is left alone', (time, app) {
    final shop = start(app);
    unawaited(purchase(app).follow());
    time.elapse(second);
    expect(shop.calls, isEmpty);
    expect(app.server.called(refresh), isEmpty);
  });

  testData('a payment on its way stays for three days', (time, app) {
    start(app).bought = Checkout.waits;
    unawaited(purchase(app).buy(Product.subscription));
    time.elapse(second);
    expect(app.read(purchaseProvider)?.step, PurchaseStep.waits);
    unawaited(purchase(app).follow());
    time.elapse(second);
    expect(app.read(purchaseProvider)?.step, PurchaseStep.waits);
    time.elapse(const Duration(days: 3));
    unawaited(purchase(app).follow());
    time.elapse(second);
    expect(app.read(purchaseProvider), isNull);
  });

  testData('coming back from the window of the store asks nothing twice', (
    time,
    app,
  ) {
    final shop = start(app)..holds = Completer();
    unawaited(purchase(app).buy(Product.subscription));
    time.elapse(second);
    unawaited(purchase(app).follow());
    time.elapse(second);
    expect(shop.calls, [('buy subscription', licenceId)]);
    shop.holds!.complete();
    time.elapse(second * 10);
  });

  testData('a store that says no leaves nothing behind', (time, app) {
    start(app).bought = Checkout.failed;
    unawaited(purchase(app).buy(Product.subscription));
    time.elapse(second);
    expect(app.read(purchaseProvider), isNull);
    expect(app.settings['user.purchase'], isNull);
  });

  testData(
    'without an answer the store may have the money: it is asked again',
    (time, app) {
      final shop = start(app)..problem = ShopProblem.offline;
      Object? error;
      unawaited(
        purchase(app)
            .buy(Product.subscription)
            .then((_) {}, onError: (Object e) => error = e),
      );
      time.elapse(second);
      expect(error, isA<ShopError>());
      expect(app.read(purchaseProvider)?.step, PurchaseStep.begun);

      shop.problem = null;
      app.server.answer(refresh, paidLicenceJson());
      app
        ..setOnline(false)
        ..setOnline(true);
      time.elapse(second * 5);
      expect(shop.calls.last, ('report', licenceId));
      expect(app.read(licenceProvider)!.state, LicenceState.active);
      expect(app.read(purchaseProvider), isNull);
    },
  );
}

final _trial = Licence.fromJson(licenceJson());
