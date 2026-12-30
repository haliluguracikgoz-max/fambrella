import 'dart:async';

import 'package:fambrella/features/licence/data/shop.dart';
import 'package:flutter/services.dart';
import 'package:purchases_flutter/purchases_flutter.dart';

/// Google Play through RevenueCat.
///
/// RevenueCat gets the id of the licence and what the store says about the purchase,
/// nothing else: no name, no address, no attribute, no identifier of the phone. It is
/// woken up only when somebody looks at the subscription, never at the start of the app.
class RevenueCatShop implements Shop {
  RevenueCatShop(this._key);

  static const _offering = 'default';
  static const _single = 'year';
  static const _entitlement = 'full';
  static const _aYear = {'P1Y', 'P12M'};
  static const _patience = Duration(seconds: 15);

  final String _key;

  /// The licence RevenueCat knows this phone by.
  String? _knownAs;
  Future<void> _turn = Future.value();

  @override
  Future<Offer> offer(String licenceId, Product product) =>
      _ask(licenceId, () async {
        final package = await _package(product).timeout(_patience);
        return Offer(price: package.storeProduct.priceString);
      });

  @override
  Future<Checkout> buy(
    String licenceId,
    Product product,
  ) => _ask(licenceId, () async {
    try {
      final package = await _package(product).timeout(_patience);
      await Purchases.purchase(PurchaseParams.package(package));
      return Checkout.paid;
    } on PlatformException catch (e) {
      switch (PurchasesErrorHelper.getErrorCode(e)) {
        case PurchasesErrorCode.purchaseCancelledError:
          return Checkout.cancelled;
        case PurchasesErrorCode.paymentPendingError:
          return Checkout.waits;
        case PurchasesErrorCode.productAlreadyPurchasedError:
          // A subscription: on another phone, or for another e-mail. A single year
          // can be bought again and again, unless the last one is not final yet.
          return switch (product) {
            Product.subscription => _restore(),
            Product.year => Checkout.waits,
          };
        case PurchasesErrorCode.storeProblemError ||
            PurchasesErrorCode.purchaseInvalidError ||
            PurchasesErrorCode.productNotAvailableForPurchaseError ||
            PurchasesErrorCode.testStoreSimulatedPurchaseError:
          return Checkout.failed;
        case final code when _isElsewhere(code):
          return Checkout.elsewhere;
        default:
          rethrow;
      }
    }
  });

  @override
  Future<Checkout> restore(String licenceId) => _ask(licenceId, _restore);

  @override
  Future<void> report(String licenceId) => _ask(
    licenceId,
    () => Purchases.syncPurchasesForResult().timeout(_patience),
  );

  Future<Checkout> _restore() async {
    try {
      final customer = await Purchases.restorePurchases();
      return customer.entitlements.active.containsKey(_entitlement)
          ? Checkout.paid
          : Checkout.nothing;
    } on PlatformException catch (e) {
      if (_isElsewhere(PurchasesErrorHelper.getErrorCode(e))) {
        return Checkout.elsewhere;
      }
      rethrow;
    }
  }

  /// RevenueCat never moves a subscription from one licence to another.
  static bool _isElsewhere(PurchasesErrorCode code) => const {
    PurchasesErrorCode.receiptAlreadyInUseError,
    PurchasesErrorCode.receiptInUseByOtherSubscriberError,
    PurchasesErrorCode.purchaseBelongsToOtherUser,
  }.contains(code);

  /// The page says "a year", and whether it renews itself. Nothing else must be sold on
  /// it.
  Future<Package> _package(Product product) async {
    final offering = (await Purchases.getOfferings()).getOffering(_offering);
    final package = switch (product) {
      Product.subscription => offering?.annual,
      Product.year => offering?.getPackage(_single),
    };
    final period = package?.storeProduct.subscriptionPeriod;
    final isIt = switch (product) {
      Product.subscription => _aYear.contains(period),
      Product.year => period == null,
    };
    if (package == null || !isIt) throw const ShopError(ShopProblem.silent);
    return package;
  }

  /// One after the other, and always as [licenceId]: nobody pays for whoever used this
  /// phone before.
  Future<T> _ask<T>(String licenceId, Future<T> Function() question) {
    final answer = _turn.then((_) async {
      try {
        await _introduce(licenceId).timeout(_patience);
        return await question();
      } on PlatformException catch (e) {
        throw ShopError(await _problem(PurchasesErrorHelper.getErrorCode(e)));
      } on TimeoutException {
        throw const ShopError(ShopProblem.silent);
      }
    });
    _turn = answer.then((_) {}, onError: (_) {});
    return answer;
  }

  /// Never without an id, which would make a customer nobody knows, and never signed out.
  Future<void> _introduce(String licenceId) async {
    if (_knownAs == licenceId) return;
    if (await Purchases.isConfigured) {
      await Purchases.logIn(licenceId);
    } else {
      await Purchases.setLogLevel(LogLevel.error);
      await Purchases.configure(
        PurchasesConfiguration(_key)
          ..appUserID = licenceId
          ..shouldShowInAppMessagesAutomatically = false
          ..deviceIdentifierCollectionMode =
              DeviceIdentifierCollectionMode.manualOnly,
      );
    }
    _knownAs = licenceId;
  }

  static Future<ShopProblem> _problem(PurchasesErrorCode code) async {
    switch (code) {
      case PurchasesErrorCode.networkError ||
          PurchasesErrorCode.offlineConnectionError:
        return ShopProblem.offline;
      case PurchasesErrorCode.purchaseNotAllowedError:
        return ShopProblem.noStore;
      default:
        try {
          final hasStore = await Purchases.canMakePayments().timeout(_patience);
          return hasStore ? ShopProblem.silent : ShopProblem.noStore;
        } on Exception {
          return ShopProblem.silent;
        }
    }
  }
}
