import 'dart:io';

import 'package:fambrella/features/licence/data/revenuecat_shop.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// The two ways to pay for a year. They cost the same.
enum Product {
  /// Renews itself every year.
  subscription,

  /// Paid once. A parent can approve it, which no store offers for a subscription, and
  /// one store account can pay it for several people.
  year,
}

/// Fambrella for a year, as the store of the phone sells it.
@immutable
class Offer {
  const Offer({required this.price});

  /// As the store writes it, in the currency of the person: "₺249,99".
  final String price;

  @override
  bool operator ==(Object other) => other is Offer && other.price == price;

  @override
  int get hashCode => price.hashCode;
}

/// How it ended when somebody wanted to buy or to restore.
enum Checkout {
  /// The store has the money. Our server may not know yet.
  paid,

  /// Not final yet: somebody pays in cash, or a parent has to approve it. The store does
  /// not say which.
  waits,

  /// The person has closed the window of the store.
  cancelled,

  /// The store account pays for another e-mail.
  elsewhere,

  /// There is nothing to restore.
  nothing,

  /// The store has said no, for example to the card.
  failed,
}

enum ShopProblem {
  offline,

  /// A phone without the store, or one whose owner may not buy.
  noStore,

  /// The store does not answer, or sells nothing at the moment.
  silent,
}

class ShopError implements Exception {
  const ShopError(this.problem);

  final ShopProblem problem;

  @override
  String toString() => 'ShopError(${problem.name})';
}

/// Where Fambrella is sold. It only ever learns the `Licence.id` of whoever is
/// signed in, so every question names it. Whatever it cannot say for sure is a
/// [ShopError]; whether the app is open is up to our server alone.
abstract interface class Shop {
  Future<Offer> offer(String licenceId, Product product);

  /// Opens the window of the store.
  Future<Checkout> buy(String licenceId, Product product);

  /// Looks for what the store account has bought before. The store may ask the person to
  /// sign in.
  Future<Checkout> restore(String licenceId);

  /// Passes on what was bought and not reported yet, without any window.
  Future<void> report(String licenceId);
}

/// As long as nothing is sold on this phone.
class ClosedShop implements Shop {
  const ClosedShop();

  static const _error = ShopError(ShopProblem.silent);

  @override
  Future<Offer> offer(String licenceId, Product product) async => throw _error;

  @override
  Future<Checkout> buy(String licenceId, Product product) async => throw _error;

  @override
  Future<Checkout> restore(String licenceId) async => throw _error;

  @override
  Future<void> report(String licenceId) async => throw _error;
}

/// Public, but not in the repository: `--dart-define=RC_KEY=…`.
const _key = String.fromEnvironment('RC_KEY');

/// With a key of RevenueCat's Test Store a purchase costs nothing. RevenueCat lets a
/// released app crash that carries one, and `build.gradle.kts` does not build it.
bool mayUseShopKey(String key, {required bool isRelease}) =>
    key.isNotEmpty && !(isRelease && key.startsWith('test_'));

final shopProvider = Provider<Shop>(
  (_) =>
      FbBuild.billing &&
          Platform.isAndroid &&
          mayUseShopKey(_key, isRelease: kReleaseMode)
      ? RevenueCatShop(_key)
      : const ClosedShop(),
);
