import 'package:fambrella/features/licence/data/purchase.dart';
import 'package:fambrella/features/licence/data/shop.dart';
import 'package:fambrella/modules/modules.dart';

extension LicenceWords on Licence {
  /// Why Fambrella is off, and what it takes to use it again.
  String overIn(L10n l10n, FbFormat format, Product next) => [
    if (until case final end?)
      if (store == null)
        l10n.licenceTrialOver(date: format.date(end))
      else if (kind == LicenceKind.year)
        l10n.licenceOnceOver(date: format.date(end))
      else
        l10n.licenceYearOver(date: format.date(end)),
    next.needed(l10n),
  ].join(' ');

  /// What is left for somebody who does not pay. Google wants it said wherever something
  /// is sold, before anybody has to tap.
  String withoutPaying(L10n l10n) =>
      hasAlarmsWhenOff ? l10n.licenceWithout : l10n.licenceWithoutAll;
}

/// Somebody of 13 to 17 reads nothing about a subscription: they are not offered one.
extension ProductWords on Product {
  bool get _isOnce => this == Product.year;

  String name(L10n l10n) => _isOnce ? l10n.licenceOnce : l10n.licenceYearly;
  String buy(L10n l10n) => _isOnce ? l10n.licenceBuy : l10n.licenceSubscribe;

  /// What comes after the free days.
  String afterTrial(L10n l10n) =>
      _isOnce ? l10n.licenceOnceTrial : l10n.licenceTrialLine;

  /// What it takes to use Fambrella again.
  String needed(L10n l10n) =>
      _isOnce ? l10n.licenceOnceBig : l10n.licenceNeeded;
  String priceLine(L10n l10n, String price) => _isOnce
      ? l10n.licenceOncePrice(price: price)
      : l10n.licencePerYear(price: price);
  String noStore(L10n l10n) =>
      _isOnce ? l10n.licenceOnceNoStore : l10n.licenceNoStore;

  /// Below the one large button.
  String bigNote(L10n l10n) => _isOnce
      ? '${l10n.licenceOnceRenews} ${l10n.licenceParent}'
      : l10n.licenceBigNote;

  /// What people would only find out afterwards. A single year comes on top of the days
  /// that are left, a subscription begins at once.
  String smallPrint(L10n l10n, {required bool hasDaysLeft}) => [
    if (_isOnce) ...[
      l10n.licenceOnceRenews,
      if (hasDaysLeft) l10n.licenceOnceStarts,
      l10n.licenceParent,
    ] else ...[
      if (hasDaysLeft) l10n.licenceStartsToday,
      l10n.licenceRenews,
      l10n.licenceEachOwn,
    ],
  ].join(' ');
}

extension PurchaseWords on Purchase {
  /// While our server does not know of it. Whether a parent has to say yes the store does
  /// not tell, so somebody of 13 to 17 always reads that they can.
  ({String title, String line}) words(
    L10n l10n, {
    required bool isOpen,
    required bool isChild,
  }) {
    final isOnce = product == Product.year;
    return switch (step) {
      PurchaseStep.waits when isChild => (
        title: l10n.licenceApproveTitle,
        line: isOpen ? l10n.licenceApproveTrial : l10n.licenceApproveLine,
      ),
      PurchaseStep.waits => (
        title: l10n.licencePendingTitle,
        line: !isOpen
            ? l10n.licencePendingLine
            : isOnce
            ? l10n.licenceOncePendingTrial
            : l10n.licencePendingTrial,
      ),
      _ => (
        title: l10n.licencePaidTitle,
        line: !isOpen
            ? l10n.licencePaidLine
            : isOnce
            ? l10n.licenceOncePaidTrial
            : l10n.licencePaidTrial,
      ),
    };
  }
}

extension CheckoutWords on Checkout {
  /// Null when the page says it itself, or when the person has closed the window.
  String? trouble(L10n l10n) => switch (this) {
    Checkout.failed => l10n.licenceFailed,
    Checkout.nothing => l10n.licenceNothing,
    Checkout.paid ||
    Checkout.waits ||
    Checkout.cancelled ||
    Checkout.elsewhere => null,
  };
}

extension ShopWords on ShopError {
  String text(L10n l10n, Product product) => switch (problem) {
    ShopProblem.offline => l10n.coreOfflineTitle,
    ShopProblem.noStore => product.noStore(l10n),
    ShopProblem.silent => l10n.licenceSilent,
  };
}
