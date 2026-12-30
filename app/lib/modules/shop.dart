import 'package:fambrella/core/open_outside.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// How long one payment for Fambrella Plus lasts.
enum PlusPeriod { yearly, monthly }

/// One way to buy Fambrella Plus.
@immutable
class PlusOffer {
  const PlusOffer({
    required this.period,
    required this.price,
    required this.amount,
    required this.currency,
  });

  final PlusPeriod period;

  /// As the shop writes it: "₺399,99".
  final String price;

  /// The same to count with: 399.99 and "TRY".
  final double amount;
  final String currency;
}

/// What our server needs to ask Google whether something was paid.
@immutable
class PlusPurchase {
  const PlusPurchase({required this.productId, required this.token});

  final String productId;
  final String token;
}

/// How buying ended.
sealed class Checkout {
  const Checkout();
}

final class Paid extends Checkout {
  const Paid(this.purchase);

  final PlusPurchase purchase;
}

/// The money is still on its way, for example because somebody pays in cash.
final class PaymentWaits extends Checkout {
  const PaymentWaits();
}

/// The person has closed the window of the shop.
final class NotBought extends Checkout {
  const NotBought();
}

/// The shop does not answer.
class ShopError implements Exception {
  const ShopError();
}

/// Where Fambrella Plus is sold.
abstract interface class Shop {
  /// Empty while nothing is for sale. Throws a [ShopError].
  Future<List<PlusOffer>> offers();

  /// Throws a [ShopError].
  Future<Checkout> buy(PlusOffer offer);

  /// What this person has paid for already, perhaps on another phone.
  Future<PlusPurchase?> restore();

  /// Opens the page on which a subscription is changed and cancelled. False when the
  /// phone cannot.
  Future<bool> manage();
}

/// As long as Fambrella Plus is not for sale.
class ClosedShop implements Shop {
  const ClosedShop(this._open);

  final Future<bool> Function(Uri uri) _open;

  static final subscriptions = Uri.https(
    'play.google.com',
    '/store/account/subscriptions',
    {'sku': 'family_plus', 'package': 'online.fambrella.app'},
  );

  @override
  Future<List<PlusOffer>> offers() async => const [];

  @override
  Future<Checkout> buy(PlusOffer offer) => throw const ShopError();

  @override
  Future<PlusPurchase?> restore() async => null;

  @override
  Future<bool> manage() => _open(subscriptions);
}

final shopProvider = Provider<Shop>(
  (ref) => ClosedShop(ref.watch(openOutsideProvider)),
);
