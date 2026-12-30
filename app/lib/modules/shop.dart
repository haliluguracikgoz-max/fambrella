import 'package:fambrella/core/fb_build.dart';
import 'package:fambrella/core/open_outside.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Nobody of 13 to 17 is offered anything to buy, or reads about it.
bool mayBuyPlus(FamilyState family) =>
    FbBuild.plus && family.me.role != Role.child;

/// Opens the page on which a subscription is changed and cancelled.
Future<void> manageSubscription(BuildContext context, WidgetRef ref) async {
  final isOpen = await ref.read(shopProvider).manage();
  if (!isOpen && context.mounted) {
    showFbToast(context, context.l10n.planShopSilent);
  }
}

/// How long one payment for Fambrella Plus lasts.
enum PlusPeriod { yearly, monthly }

/// One way to buy Fambrella Plus.
@immutable
class PlusOffer {
  const PlusOffer({
    required this.period,
    required this.price,
    required this.amount,
  });

  final PlusPeriod period;

  /// As the shop writes it: "₺399,99".
  final String price;

  /// The same to count with: 399.99.
  final double amount;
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

  /// What this person has bought already, perhaps on another phone or just before the
  /// app was closed. Throws a [ShopError].
  Future<Checkout> restore();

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
  Future<Checkout> restore() async => const NotBought();

  @override
  Future<bool> manage() => _open(subscriptions);
}

final shopProvider = Provider<Shop>(
  (ref) => ClosedShop(ref.watch(openOutsideProvider)),
);
