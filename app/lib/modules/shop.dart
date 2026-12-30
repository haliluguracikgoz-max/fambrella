import 'dart:io';

import 'package:fambrella/core/fb_build.dart';
import 'package:fambrella/core/open_outside.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/modules/play_shop.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Nobody of 13 to 17 is offered anything to buy, or reads about it.
bool mayBuyPlus(FamilyState family) =>
    FbBuild.plus && family.me.role != Role.child;

/// Where Google Play changes and ends a subscription. We cannot do it for anybody.
final _subscriptions = Uri.https(
  'play.google.com',
  '/store/account/subscriptions',
  {'sku': 'family_plus', 'package': 'online.fambrella.app'},
);

/// Opens the page on which a subscription is changed and cancelled.
Future<void> manageSubscription(BuildContext context, WidgetRef ref) async {
  final isOpen = await ref.read(openOutsideProvider)(_subscriptions);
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
    required this.id,
    required this.period,
    required this.price,
    required this.amount,
  });

  /// What the shop calls it.
  final String id;
  final PlusPeriod period;

  /// As the shop writes it: "₺399,99".
  final String price;

  /// The same to count with: 399.99.
  final double amount;
}

/// The proof that somebody has paid. Our server checks it without asking anybody.
@immutable
class PlusPurchase {
  const PlusPurchase({
    required this.text,
    required this.signature,
    required this.token,
    required this.accountId,
    required this.isConfirmed,
  });

  /// What the shop wrote about it. Every character counts, [signature] covers them all.
  final String text;
  final String signature;

  /// How the shop finds it again.
  final String token;

  /// What [Shop.buy] was given.
  final String? accountId;

  /// The shop has already heard that it arrived.
  final bool isConfirmed;
}

/// What the shop says about a person.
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

final class NotBought extends Checkout {
  const NotBought();
}

/// The shop does not answer.
class ShopError implements Exception {
  const ShopError();
}

/// Where Fambrella Plus is sold. Whatever it cannot say for sure is a [ShopError].
abstract interface class Shop {
  /// Something has changed outside [buy], for example because money has arrived.
  Stream<void> get news;

  /// Empty while nothing is for sale.
  Future<List<PlusOffer>> offers();

  /// Opens the window of the shop. [accountId] stays with the purchase and tells later
  /// for whom it was made.
  Future<Checkout> buy(PlusOffer offer, {required String accountId});

  /// What the person has at this moment.
  Future<Checkout> owned();

  /// Says that a purchase has arrived. After three days without it the shop gives the
  /// money back.
  Future<void> confirm(PlusPurchase purchase);
}

/// As long as nothing is sold on this kind of phone.
class ClosedShop implements Shop {
  const ClosedShop();

  @override
  Stream<void> get news => const Stream.empty();

  @override
  Future<List<PlusOffer>> offers() async => const [];

  @override
  Future<Checkout> buy(PlusOffer offer, {required String accountId}) async =>
      throw const ShopError();

  @override
  Future<Checkout> owned() async => throw const ShopError();

  @override
  Future<void> confirm(PlusPurchase purchase) async => throw const ShopError();
}

final shopProvider = Provider<Shop>(
  (_) => FbBuild.plus && Platform.isAndroid ? PlayShop() : const ClosedShop(),
);
