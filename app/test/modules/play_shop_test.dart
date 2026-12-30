import 'dart:async';

import 'package:fake_async/fake_async.dart';
import 'package:fambrella/modules/play_shop.dart';
import 'package:fambrella/modules/shop.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:in_app_purchase_android/billing_client_wrappers.dart';

const _offer = PlusOffer(
  id: 'token-yearly',
  period: PlusPeriod.yearly,
  price: '₺399,99',
  amount: 399.99,
);

void main() {
  late _Client client;
  late PlayShop shop;

  setUp(() {
    shop = PlayShop(client: (listener) => client = _Client(listener));
  });

  Matcher noAnswer() => throwsA(isA<ShopError>());

  test('sells the two plans at the price that everybody pays', () async {
    client.products = [
      _product([
        _plan('monthly', price: '₺49,99', micros: 49990000),
        _plan('yearly', price: '₺399,99', micros: 399990000),
        _plan('yearly', offerId: 'winback', price: '₺9,99', micros: 9990000),
        _plan('weekly', price: '₺19,99', micros: 19990000),
      ]),
    ];
    final offers = await shop.offers();
    expect(
      [for (final o in offers) (o.id, o.period, o.price, o.amount)],
      [
        ('token-monthly', PlusPeriod.monthly, '₺49,99', 49.99),
        ('token-yearly', PlusPeriod.yearly, '₺399,99', 399.99),
      ],
    );
  });

  test('nothing is for sale before it is set up', () async {
    expect(await shop.offers(), isEmpty);
  });

  group('without Google Play', () {
    test('it cannot say anything, and asks only once', () async {
      client.connects = BillingResponse.billingUnavailable;
      await expectLater(shop.offers(), noAnswer());
      expect(client.connections, 1);
      await expectLater(shop.owned(), noAnswer());
      expect(client.connections, 2);
    });

    test('a lost connection is not "you have nothing"', () async {
      client.answers = BillingResponse.serviceDisconnected;
      await expectLater(shop.owned(), noAnswer());
      await expectLater(shop.offers(), noAnswer());
    });

    test('an error of the plugin is no answer either', () async {
      client.error = PlatformException(code: 'UNAVAILABLE');
      await expectLater(shop.owned(), noAnswer());
      await expectLater(shop.buy(_offer, accountId: 'account'), noAnswer());
    });

    test('nobody waits longer than ten seconds', () {
      fakeAsync((time) {
        client.connecting = Completer();
        Object? error;
        shop.owned().then((_) {}, onError: (Object e) => error = e).ignore();
        time.elapse(const Duration(seconds: 9));
        expect(error, isNull);
        time.elapse(const Duration(seconds: 1));
        expect(error, isA<ShopError>());
      });
    });
  });

  test('two questions at once share one connection', () async {
    client.connecting = Completer();
    final both = [shop.offers(), shop.owned()].wait;
    await pumpEventQueue();
    expect(client.connections, 1);
    client.connecting!.complete();
    await both;
  });

  group('buying', () {
    test('says for whom, and brings the proof untouched', () async {
      final buying = shop.buy(_offer, accountId: 'account');
      await pumpEventQueue();
      expect(client.launched, (
        product: 'family_plus',
        offer: 'token-yearly',
        accountId: 'account',
      ));
      client.end(BillingResponse.ok, [_purchase()]);
      final paid = await buying as Paid;
      expect(paid.purchase.text, '{"orderId":"GPA.1",  "autoRenewing":true}');
      expect(paid.purchase.signature, 'signature');
      expect(paid.purchase.token, 'token');
      expect(paid.purchase.accountId, 'account');
      expect(paid.purchase.isConfirmed, isFalse);
    });

    test('closing the window buys nothing', () async {
      final buying = shop.buy(_offer, accountId: 'account');
      await pumpEventQueue();
      client.end(BillingResponse.userCanceled);
      expect(await buying, isA<NotBought>());
    });

    test('cash takes its time', () async {
      final buying = shop.buy(_offer, accountId: 'account');
      await pumpEventQueue();
      client.end(BillingResponse.ok, [
        _purchase(state: PurchaseStateWrapper.pending),
      ]);
      expect(await buying, isA<PaymentWaits>());
    });

    test('whoever has it already gets it', () async {
      client
        ..launches = BillingResponse.itemAlreadyOwned
        ..purchases = [_purchase(isAcknowledged: true)];
      final paid = await shop.buy(_offer, accountId: 'account') as Paid;
      expect(paid.purchase.isConfirmed, isTrue);
    });

    test('the window that does not open is an error', () async {
      client.launches = BillingResponse.error;
      await expectLater(shop.buy(_offer, accountId: 'account'), noAnswer());
    });
  });

  test('knows what somebody has', () async {
    expect(await shop.owned(), isA<NotBought>());
    client.purchases = [_purchase(product: 'something_else')];
    expect(await shop.owned(), isA<NotBought>());
    client.purchases = [_purchase(state: PurchaseStateWrapper.pending)];
    expect(await shop.owned(), isA<PaymentWaits>());
    client.purchases = [
      _purchase(state: PurchaseStateWrapper.pending),
      _purchase(),
    ];
    expect(await shop.owned(), isA<Paid>());
  });

  test('tells when something happens outside the window', () async {
    var news = 0;
    final listening = shop.news.listen((_) => news++);
    client.end(BillingResponse.ok, [_purchase()]);
    await pumpEventQueue();
    expect(news, 1);

    // What happens in the window is the answer to it, not news.
    final buying = shop.buy(_offer, accountId: 'account');
    await pumpEventQueue();
    client.end(BillingResponse.ok, [_purchase()]);
    await buying;
    expect(news, 1);
    await listening.cancel();
  });

  test('confirms a purchase', () async {
    client.purchases = [_purchase()];
    final paid = await shop.owned() as Paid;
    await shop.confirm(paid.purchase);
    expect(client.acknowledged, ['token']);
    client.answers = BillingResponse.error;
    await expectLater(shop.confirm(paid.purchase), noAnswer());
  });
}

ProductDetailsWrapper _product(List<SubscriptionOfferDetailsWrapper> offers) =>
    ProductDetailsWrapper(
      description: '',
      name: 'Fambrella Plus',
      productId: 'family_plus',
      productType: ProductType.subs,
      subscriptionOfferDetails: offers,
      title: 'Fambrella Plus',
    );

SubscriptionOfferDetailsWrapper _plan(
  String plan, {
  required String price,
  required int micros,
  String? offerId,
}) => SubscriptionOfferDetailsWrapper(
  basePlanId: plan,
  offerId: offerId,
  offerTags: const [],
  offerIdToken: 'token-${offerId ?? plan}',
  pricingPhases: [
    PricingPhaseWrapper(
      billingCycleCount: 0,
      billingPeriod: plan == 'yearly' ? 'P1Y' : 'P1M',
      formattedPrice: price,
      priceAmountMicros: micros,
      priceCurrencyCode: 'TRY',
      recurrenceMode: RecurrenceMode.infiniteRecurring,
    ),
  ],
);

PurchaseWrapper _purchase({
  String product = 'family_plus',
  PurchaseStateWrapper state = PurchaseStateWrapper.purchased,
  bool isAcknowledged = false,
}) => PurchaseWrapper(
  orderId: 'GPA.1',
  packageName: 'online.fambrella.app',
  purchaseTime: 0,
  purchaseToken: 'token',
  signature: 'signature',
  products: [product],
  isAutoRenewing: true,
  // Two spaces: nobody may tidy it up, the signature would not fit any more.
  originalJson: '{"orderId":"GPA.1",  "autoRenewing":true}',
  isAcknowledged: isAcknowledged,
  purchaseState: state,
  obfuscatedAccountId: 'account',
);

/// The billing client of the plugin, as it behaves on a phone.
class _Client extends Fake implements BillingClient {
  _Client(this._onPurchases);

  final PurchasesUpdatedListener _onPurchases;

  BillingResponse connects = BillingResponse.ok;
  BillingResponse answers = BillingResponse.ok;
  BillingResponse launches = BillingResponse.ok;
  PlatformException? error;
  Completer<void>? connecting;
  List<ProductDetailsWrapper> products = const [];
  List<PurchaseWrapper> purchases = const [];

  int connections = 0;
  ({String product, String? offer, String? accountId})? launched;
  final acknowledged = <String>[];

  /// The window closes, or something happens without one.
  void end(BillingResponse code, [List<PurchaseWrapper> list = const []]) =>
      _onPurchases(
        PurchasesResultWrapper(
          responseCode: code,
          billingResult: BillingResultWrapper(responseCode: code),
          purchasesList: list,
        ),
      );

  BillingResultWrapper _result(BillingResponse code) {
    if (error case final error?) throw error;
    return BillingResultWrapper(responseCode: code);
  }

  @override
  Future<BillingResultWrapper> startConnection({
    required void Function() onBillingServiceDisconnected,
    Object? billingChoiceMode,
    Object? pendingPurchasesParams,
  }) async {
    connections++;
    await connecting?.future;
    return BillingResultWrapper(responseCode: connects);
  }

  @override
  Future<ProductDetailsResponseWrapper> queryProductDetails({
    required List<ProductWrapper> productList,
  }) async => ProductDetailsResponseWrapper(
    billingResult: _result(answers),
    productDetailsList: products,
  );

  @override
  Future<PurchasesResultWrapper> queryPurchases(ProductType _) async =>
      PurchasesResultWrapper(
        // The real one says this whatever happened.
        responseCode: BillingResponse.ok,
        billingResult: _result(answers),
        purchasesList: answers == BillingResponse.ok ? purchases : const [],
      );

  @override
  Future<BillingResultWrapper> launchBillingFlow({
    required String product,
    String? offerToken,
    String? accountId,
    String? obfuscatedProfileId,
    String? oldProduct,
    String? purchaseToken,
    Object? replacementMode,
  }) async {
    launched = (product: product, offer: offerToken, accountId: accountId);
    return _result(launches);
  }

  @override
  Future<BillingResultWrapper> acknowledgePurchase(String token) async {
    final result = _result(answers);
    acknowledged.add(token);
    return result;
  }
}
