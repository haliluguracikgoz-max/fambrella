import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/modules/shop.dart';
import 'package:flutter/services.dart';
import 'package:in_app_purchase_android/billing_client_wrappers.dart';

/// Google Play.
///
/// It talks to the billing client itself and not to `InAppPurchase`, which answers "you
/// have nothing" also when Google Play has not answered at all. For us that is the
/// difference between a subscription that has ended and one that goes on. The manager of
/// the plugin is no help either: without Google Play on the phone it asks for ever.
class PlayShop implements Shop {
  PlayShop({
    BillingClient Function(PurchasesUpdatedListener onPurchases)? client,
  }) {
    _client = client?.call(_onPurchases) ?? BillingClient(_onPurchases, null);
  }

  static const _product = 'family_plus';
  static const _periods = {
    'yearly': PlusPeriod.yearly,
    'monthly': PlusPeriod.monthly,
  };
  static const _patience = Duration(seconds: 10);

  late final BillingClient _client;
  final _news = StreamController<void>.broadcast();
  Future<void>? _connecting;

  /// Waits for what the person does in the window of Google Play.
  Completer<PurchasesResultWrapper>? _window;

  @override
  Stream<void> get news => _news.stream;

  @override
  Future<List<PlusOffer>> offers() async {
    final answer = await _ask(
      () => _client.queryProductDetails(
        productList: const [
          ProductWrapper(productId: _product, productType: ProductType.subs),
        ],
      ),
      (answer) => answer.responseCode,
    );
    return [
      for (final product in answer.productDetailsList)
        for (final offer
            in product.subscriptionOfferDetails ??
                const <SubscriptionOfferDetailsWrapper>[])
          // With an id it is a special price for a few, without one the price for all.
          if (_periods[offer.basePlanId] case final period?
              when offer.offerId == null)
            PlusOffer(
              id: offer.offerIdToken,
              period: period,
              price: offer.pricingPhases.last.formattedPrice,
              amount: offer.pricingPhases.last.priceAmountMicros / 1000000,
            ),
    ];
  }

  @override
  Future<Checkout> buy(PlusOffer offer, {required String accountId}) async {
    final window = _window = Completer();
    try {
      final opened = await _ask(
        () => _client.launchBillingFlow(
          product: _product,
          offerToken: offer.id,
          accountId: accountId,
        ),
        // Any answer will do, it is looked at below.
        (_) => BillingResponse.ok,
      );
      if (opened.responseCode != BillingResponse.ok) {
        return await _ending(opened.responseCode, const []);
      }
      final result = await window.future;
      return await _ending(result.responseCode, result.purchasesList);
    } finally {
      if (_window == window) _window = null;
    }
  }

  Future<Checkout> _ending(
    BillingResponse code,
    List<PurchaseWrapper> purchases,
  ) async => switch (code) {
    BillingResponse.ok => _checkout(purchases),
    BillingResponse.userCanceled => const NotBought(),
    BillingResponse.itemAlreadyOwned => await owned(),
    _ => throw const ShopError(),
  };

  @override
  Future<Checkout> owned() async {
    final answer = await _ask(
      () => _client.queryPurchases(ProductType.subs),
      // Its own `responseCode` says "ok" whatever happened.
      (answer) => answer.billingResult.responseCode,
    );
    return _checkout(answer.purchasesList);
  }

  Checkout _checkout(List<PurchaseWrapper> purchases) {
    PurchaseWrapper? find(PurchaseStateWrapper state) =>
        purchases.firstWhereOrNull(
          (purchase) =>
              purchase.purchaseState == state &&
              purchase.products.contains(_product),
        );
    if (find(PurchaseStateWrapper.purchased) case final paid?) {
      return Paid(
        PlusPurchase(
          text: paid.originalJson,
          signature: paid.signature,
          token: paid.purchaseToken,
          accountId: paid.obfuscatedAccountId,
          isConfirmed: paid.isAcknowledged,
        ),
      );
    }
    return find(PurchaseStateWrapper.pending) == null
        ? const NotBought()
        : const PaymentWaits();
  }

  @override
  Future<void> confirm(PlusPurchase purchase) async {
    await _ask(
      () => _client.acknowledgePurchase(purchase.token),
      (answer) => answer.responseCode,
    );
  }

  void _onPurchases(PurchasesResultWrapper result) {
    final window = _window;
    _window = null;
    window == null ? _news.add(null) : window.complete(result);
  }

  /// Every question begins with connecting, because Google Play drops everybody when it
  /// updates itself. While there is a connection this costs nothing.
  Future<T> _ask<T>(
    Future<T> Function() question,
    BillingResponse Function(T answer) codeOf,
  ) async {
    try {
      final answer = await _connected()
          .then((_) => question())
          .timeout(_patience);
      if (codeOf(answer) == BillingResponse.ok) return answer;
    } on PlatformException {
      // The plugin cannot do it at this moment.
    } on TimeoutException {
      // Nobody waits any longer.
    }
    throw const ShopError();
  }

  /// Google Play refuses to connect somebody twice at the same time.
  Future<void> _connected() =>
      _connecting ??= _connect().whenComplete(() => _connecting = null);

  Future<void> _connect() async {
    final answer = await _client.startConnection(
      onBillingServiceDisconnected: () {},
    );
    if (answer.responseCode != BillingResponse.ok) throw const ShopError();
  }
}
